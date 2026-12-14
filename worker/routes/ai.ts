import { Hono } from 'hono';
import type { Env } from '../env';
import { budgetKey, reserveBudget } from '../budget';
import type { Context } from 'hono';

export const aiRoutes = new Hono<{ Bindings: Env }>();

// Kept exported for compatibility with existing unit tests
export function getGeminiApiKeys(env: Pick<Env, 'GEMINI_API_KEY' | 'GEMINI_API_KEY_2' | 'GEMINI_API_KEY_3'>): string[] {
  const candidates = [env.GEMINI_API_KEY, env.GEMINI_API_KEY_2, env.GEMINI_API_KEY_3];
  const unique: string[] = [];
  for (const raw of candidates) {
    const trimmed = (raw || '').trim();
    if (trimmed.length >= 10 && !unique.includes(trimmed)) {
      unique.push(trimmed);
    }
  }
  return unique;
}

export function isQuotaOrRateLimitError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const anyErr = err as { status?: number; code?: number; message?: string };
  if (anyErr.status === 429 || anyErr.code === 429) return true;
  const msg = String(anyErr.message || err).toUpperCase();
  return msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') || msg.includes('QUOTA') || msg.includes('RATE');
}

async function runWorkersAI(
  c: Context<{ Bindings: Env }>,
  systemPrompt: string,
  userPrompt: string,
  temperature = 0.35,
  maxTokens = 420
): Promise<string | null> {
  if (!c.env.AI || typeof c.env.AI.run !== 'function') return null;
  const key = await budgetKey('ai', c.req.header('cf-connecting-ip') || 'local');
  try {
      if (!await reserveBudget(c.env.DB, key, 60, 60) ||
          !await reserveBudget(c.env.DB, 'ai:daily', 86400, 1500)) return null;
      const res = await c.env.AI.run('@cf/meta/llama-3.1-8b-instruct-fast', {
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        temperature,
        max_tokens: maxTokens,
      });
      const text =
        typeof res === 'string'
          ? res.trim()
          : typeof res?.response === 'string'
          ? res.response.trim()
          : '';
      return text || null;
    } catch {
      return null;
    }
}

export function parseJsonLoose<T>(raw: string): T | null {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const match = cleaned.match(/\{[\s\S]*\}/);
  const candidate = match ? match[0] : cleaned;
  try {
    return JSON.parse(candidate) as T;
  } catch {
    // Retry after fixing common LLM JSON issues (trailing commas, raw newlines inside strings)
    const repaired = candidate
      .replace(/,\s*([}\]])/g, '$1')
      .replace(/\r?\n/g, ' ');
    try {
      return JSON.parse(repaired) as T;
    } catch {
      return null;
    }
  }
}

function cleanExtractedField(val: string): string {
  return val
    .trim()
    .replace(/^\*\*|\*\*$/g, '')
    .replace(/^["'«»]+|["'«»]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractRefineResult(raw: string): { feedback: string; suggestion: string } | null {
  if (!raw || !raw.trim()) return null;

  // 1. Structured JSON (strict or loose, English or Arabic keys)
  const parsed = parseJsonLoose<Record<string, unknown>>(raw);
  if (parsed && typeof parsed === 'object') {
    const fb =
      parsed.feedback ??
      parsed.note ??
      parsed['الملاحظة'] ??
      parsed['ملاحظة'] ??
      parsed['التقييم'];
    const sg =
      parsed.suggestion ??
      parsed.refined ??
      parsed['المقترح'] ??
      parsed['الاقتراح'] ??
      parsed['اقتراح'] ??
      parsed['الصياغة المقترحة'] ??
      parsed['الصياغة المحسنة'];
    if (typeof fb === 'string' && typeof sg === 'string') {
      const feedback = cleanExtractedField(fb);
      const suggestion = cleanExtractedField(sg);
      if (feedback.length >= 8 && suggestion.length >= 8) {
        return { feedback, suggestion };
      }
    }
  }

  // 2. Semi-structured JSON-like key/value extraction
  const jsonFieldMatch = raw.match(
    /"?(?:feedback|الملاحظة|ملاحظة)"?\s*:\s*"([\s\S]*?)"\s*[,\n]\s*"?(?:suggestion|المقترح|الصياغة(?:\s+المقترحة)?)"?\s*:\s*"([\s\S]*?)"/i
  );
  if (jsonFieldMatch) {
    const feedback = cleanExtractedField(jsonFieldMatch[1]);
    const suggestion = cleanExtractedField(jsonFieldMatch[2]);
    if (feedback.length >= 8 && suggestion.length >= 8) {
      return { feedback, suggestion };
    }
  }

  // 3. Labeled Arabic or English text (e.g., "الملاحظة: ... \n المقترح: ...")
  const normalized = raw.replace(/\r/g, '').replace(/\*\*/g, '').trim();
  const labelMatch = normalized.match(
    /(?:^|\n)\s*(?:[-•*\d.)]+\s*)?(?:الملاحظة(?:\s+التربوية)?|ملاحظة(?:\s+تربوية)?|التقييم|feedback)\s*[:：\-]\s*([\s\S]*?)\n+\s*(?:[-•*\d.)]+\s*)?(?:الصياغة\s+المقترحة|الصياغة\s+المحسّ?نة|المقترح|الاقتراح|اقتراح|العبارة\s+المقترحة|التوجيه\s+المقترح|suggestion)\s*[:：\-]\s*([\s\S]+)$/i
  );
  if (labelMatch) {
    const feedback = cleanExtractedField(labelMatch[1]);
    const suggestion = cleanExtractedField(labelMatch[2]);
    if (feedback.length >= 8 && suggestion.length >= 8) {
      return { feedback, suggestion };
    }
  }

  // 4. Fallback: two distinct non-trivial lines/paragraphs from the LLM
  const blocks = normalized
    .split(/\n+/)
    .map((line) => line.replace(/^[-•*\d.)]+\s*/, '').trim())
    .filter((line) => line.length >= 15 && !line.startsWith('{') && !line.startsWith('```'));
  if (blocks.length >= 2) {
    return {
      feedback: cleanExtractedField(blocks[0]),
      suggestion: cleanExtractedField(blocks.slice(1).join(' ')),
    };
  }

  return null;
}

// Dynamic Arabic Pedagogical Analyzer (instant, zero-cost, analyzes the teacher's ACTUAL text!)
function analyzeGoalLocally(text: string, context: string) {
  const weakVerbs = ['تفهم', 'تعرف', 'تستوعب', 'تدرك', 'تتعلم', 'تطلع', 'تلم', 'يفهم', 'يعرف'];
  const foundWeak = weakVerbs.find((v) => text.includes(v));
  const hasEvidence = /بطاقة|مثال|تعلل|تشرح|تصنف|تستخرج|تكتب|تحل|دقيق|خروج|فردي/.test(text);
  const topicLabel = context ? `في درس «${context}»` : 'في الدرس';

  let feedback = '';
  if (foundWeak && !hasEvidence) {
    feedback = `لاحظت استخدام الفعل «${foundWeak}» وهو فعل داخلي يصعب قياسه مباشرة، كما ينقص الهدف دليل تحقق فردي سريع؛ استبدليه بفعل أداء ظاهر (مثل: تصنّف، تستخرج، تبرّر) مربوطًا بمهمة ختامية قصيرة.`;
  } else if (foundWeak) {
    feedback = `وجود دليل تحقق في صياغتك نقطة قوة ممتازة! فقط استبدلي الفعل غير القابل للملاحظة «${foundWeak}» بفعل أدائي مباشر مثل (تستدل، تقارن، تصنّف) ليصبح الهدف قابلًا للرصد الفوري.`;
  } else if (!hasEvidence) {
    feedback = `الفعل في صياغتك واضح وقابل للملاحظة؛ لرفع فاعليته أضيفي دليل تحقق فردي في نهاية الحصة (مثل بطاقة خروج من دقيقتين) للتأكد من إتقان كل طالبة.`;
  } else {
    feedback = `صياغة متماسكة تجمع بين الفعل الأدائي ودليل التحقق! يمكنكِ اختصارها قليلًا لتبقى واضحة ومعلّقة أمام الطالبات طوال الحصة.`;
  }

  const suggestion = `أن تصنّف الطالبة الفكرة الرئيسة ${topicLabel} وتقدّم مثالًا أو تعليلًا فرديًا صحيحًا في بطاقة خروج خلال دقيقتين.`;
  return { source: 'smart-local', feedback, suggestion };
}

function analyzeClassroomLocally(text: string) {
  const hasNegative = /لا تتكلم|ممنوع|اسكت|هدوء|توقف|بسرعة|أزعج|فوضى/.test(text);
  const hasSteps = /[1-3١-٣]|أولًا|ثانيًا|خطو/.test(text);

  const feedback = hasNegative
    ? 'تجنّبي صيغة النهي أو اللوم المباشر لأنها تزيد التوتر؛ حوّلي التوجيه إلى ٣ خطوات إيجابية قصيرة تحدّد ماذا تفعل الطالبة بالضبط وبزمن واضح.'
    : hasSteps
    ? 'رائع أنكِ قسّمتِ التوجيه إلى خطوات واضحة؛ أضيفي إشارة بدء بصرية أو صوتية ثابتة (مثل الجرس أو العدّ التنازلي) لتثبيت الروتين دون تكرار الكلام.'
    : 'توجيه لطيف ومحترم؛ لتسريع استجابة الطالبات خلال ٣٠ ثانية، قسّميه إلى ٣ خطوات مرقّمة تنتهي بإشارة بدء واضحة.';

  const suggestion =
    '«أمامنا ٣ خطوات واضحة: ١) نضع الأقلام جانبًا، ٢) توزع قائدة المجموعة البطاقات خلال ٣٠ ثانية، ٣) عند إشارة الجرس نبدأ الحل بهدوء.»';
  return { source: 'smart-local', feedback, suggestion };
}

export function answerQuestionLocally(question: string, stage: string): string {
  const q = question.toLowerCase();

  // 1. Learning goal & individual evidence («دليل تحقق الهدف التعليمي») — strictly separated from certificate QR verification!
  if (/دليل\s*تحقق|بطاق[ةه]\s*خروج|هدف|صياغ|مخرج/.test(q) && !/شهاد|qr|رمز\s*التحقق/.test(q)) {
    return 'لإضافة دليل تحقق لهدفكِ التعليمي، اربطي الفعل الأدائي بمهمة فردية سريعة تكشف إتقان كل طالبة في آخر دقيقتين؛ مثلًا: «أن تصنّف الطالبة أربع جمل جديدة إلى اسمية وفعلية، وتبرّر اختيارها في بطاقة خروج فردية خلال دقيقتين».';
  }

  // 2. Attendance certificate & QR verification — honest policy explanation without guessing participant status
  if (/شهاد|qr|رمز\s*التحقق|طباع|تأكيد\s*الحضور/.test(q)) {
    return 'إصدار شهادة الحضور يخضع لسياسة المدرسة ونمط الجلسة: في السياسة التلقائية يتطلب إتمام المتطلبات الأساسية للورشة، وفي السياسة اليدوية يتطلب تأكيد حضوركِ وإصدار الشهادة من المدرّبة (ولا تؤثر درجة القياس القبلي أو البعدي على استحقاق الشهادة). وبعد الإصدار يمكنكِ حفظها بصيغة PNG أو طباعتها PDF والتحقق منها عبر رمز QR.';
  }

  // 3. Lesson time design (7 exact categories)
  if (/وقت|دقيق|زمن|تأخر|انقطع/.test(q)) {
    if (/40|٤٠/.test(q)) {
      return 'توزيع مرن مقترح لحصة ٤٠ دقيقة بالفئات السبع: التمهيد ٣، النمذجة ٧، التدريب الموجه ٩، التطبيق المستقل ١١، الغلق والتحقق ٥، الانتقالات ٣، الهامش المرن ٢ (المجموع ٤٠ دقيقة). احمي الغلق والتحقق كخط أحمر لا يُمس.';
    }
    return 'توزيع مرن مقترح لحصة ٤٥ دقيقة بالفئات السبع: التمهيد ٤، النمذجة ٨، التدريب الموجه ١٠، التطبيق المستقل ١٢، الغلق والتحقق ٥، الانتقالات ٣، الهامش المرن ٣ (المجموع ٤٥ دقيقة). وعند أي طارئ اختصري من الهامش المرن أو التمهيد بدل التضحية بالتحقق الفردي.';
  }

  // 4. Classroom management & transitions
  if (/صف|ضجيج|انتقال|فوضى|مجموع/.test(q)) {
    return 'لضبط الانتقال بين الأنشطة خلال دقيقة واحدة: ثبّتي روتينًا من ٣ خطوات قصيرة + إشارة بدء واضحة (جرس أو عدّ تنازلي مرئي) + تحديد دور قائدة المجموعة لتوزيع الأدوات قبل بدء الشرح.';
  }

  return `سؤال مهم في مرحلة (${stage || 'الورشة'})! القاعدة الذهبية في «البوصلة التربوية» هي: حدّدي هدفًا واحدًا قابلًا للملاحظة مع دليل تحقق فردي، احمي زمن التطبيق والغلق، واستخدمي روتينًا صفيًا قصيرًا ووقائيًا لتوفير الوقت والجهد.`;
}

aiRoutes.post('/refine', async (c) => {
  const body = await c.req
    .json<{ station?: 'goal' | 'classroom'; text?: string; context?: string }>()
    .catch(() => null);

  if (!body || typeof body !== 'object') {
    return c.json({ error: 'بيانات الطلب غير صالحة.' }, 400);
  }

  const station = body.station === 'classroom' ? 'classroom' : 'goal';
  const text = (body.text || '').trim();
  const context = (body.context || '').trim();
  if (!text) {
    return c.json({ error: 'يرجى كتابة مسودة أولية قبل طلب التحسين الذكي.' }, 400);
  }

  const fallback = station === 'goal' ? analyzeGoalLocally(text, context) : analyzeClassroomLocally(text);

  const systemPrompt =
    'أنتِ موجّهة تربوية سعودية خبيرة للمعلمات. أجيبي بالعربية الفصحى الرشيقة بصيغة المؤنث، وبسطرين محددين فقط دون مقدمات:\nالملاحظة: (جملتان مركّزتان)\nالمقترح: (صياغة جاهزة للاستخدام)';
  const userPrompt =
    station === 'goal'
      ? `اقرئي مسودة الهدف التعليمي التالية لدرس (${context || 'عام'}): «${text}».
اكتبي:
الملاحظة: ملاحظة تربوية مركّزة في جملتين.
المقترح: صياغة هدف محسّنة بفعل أداء قابل للملاحظة ودليل تحقق فردي في جملة واحدة.`
      : `اقرئي عبارة الروتين الصفي التالية: «${text}».
اكتبي:
الملاحظة: ملاحظة تربوية مركّزة في جملتين.
المقترح: عبارة توجيه صفية إيجابية قصيرة من 3 خطوات مرقّمة دون لوم.`;

  const raw = await runWorkersAI(c, systemPrompt, userPrompt, 0.35, 380);
  if (raw) {
    const parsed = extractRefineResult(raw);
    if (parsed) {
      return c.json({
        source: 'workers-ai',
        feedback: parsed.feedback,
        suggestion: parsed.suggestion,
      });
    }
  }

  return c.json(fallback);
});

aiRoutes.post('/plan-summary', async (c) => {
  const body = await c.req
    .json<{
      teacherName?: string;
      lessonTopic?: string;
      goal?: string;
      priority?: string;
      timeReason?: string;
      routine?: string;
      weekPractice?: string;
    }>()
    .catch(() => null);

  if (!body || typeof body !== 'object') {
    return c.json({ error: 'بيانات الطلب غير صالحة.' }, 400);
  }

  const name = body.teacherName ? `أ. ${body.teacherName.replace(/^أ\.\s*/, '')}` : 'أستاذتي الفاضلة';
  const topic = body.lessonTopic || 'حصتكِ القادمة';
  const practice = body.weekPractice || 'تثبيت دليل التحقق الفردي وحماية زمن الغلق';

  const fallback = {
    source: 'smart-local',
    recommendation: `يا ${name}، جرّبي «${practice}» في درس «${topic}». احفظي وقتًا للتحقق الفردي وسجّلي ملاحظة واحدة عمّا ظهر في إجابات الطالبات، ثم حددي تعديل الحصة التالية.`,
  };

  const systemPrompt =
    'أنتِ موجّهة تربوية سعودية. اكتبي توصية عربية دافئة ومهنية في ٣ أسطر فقط (بحد أقصى ٥٥ كلمة) بصيغة المؤنث وبلا مقدمات أو نجوم.';
  const userPrompt = `لخّصي توصية مخصصة للمعلمة حول درس «${topic}»:
- الهدف: ${body.goal || '—'}
- أولوية الحصة: ${body.priority || '—'}
- الروتين الصفي: ${body.routine || '—'}
- ممارسة الأسبوع: ${practice}`;

  const text = await runWorkersAI(c, systemPrompt, userPrompt, 0.4, 240);
  if (text) {
    return c.json({ source: 'workers-ai', recommendation: text });
  }

  return c.json(fallback);
});

aiRoutes.post('/impact-summary', async (c) => {
  const body = await c.req
    .json<{
      schoolName?: string;
      presenterName?: string;
      principalName?: string;
      totalParticipants?: number;
      matchedPairsCount?: number;
      preAvgPercent?: number | null;
      postAvgPercent?: number | null;
      percentagePointDiff?: number | null;
      satisfactionAvg?: number | null;
    }>()
    .catch(() => null);

  if (!body || typeof body !== 'object') {
    return c.json({ error: 'بيانات الطلب غير صالحة.' }, 400);
  }

  const hasPaired = (body.matchedPairsCount || 0) > 0 && body.preAvgPercent != null && body.postAvgPercent != null;
  const diffVal = body.percentagePointDiff ?? 0;
  const diffText = diffVal >= 0 ? `+${diffVal}` : `${diffVal}`;

  const fallbackSummary = hasPaired
    ? `نُفّذت ورشة «البوصلة التربوية» في ${body.schoolName || 'المدرسة'} بقيادة أ. ${body.presenterName || 'المدرّبة'} بمشاركة ${body.totalParticipants || 0} معلمة (${body.matchedPairsCount} زوج قياس مكتمل). أظهر القياس المزدوج تغيّرًا من ${body.preAvgPercent}٪ قبليًا إلى ${body.postAvgPercent}٪ بعديًا بفارق ${diffText} نقطة مئوية${body.satisfactionAvg ? `، مع متوسط رضا ${body.satisfactionAvg} من ٥` : ''}؛ ويوصى بمتابعة تطبيق «بوصلة حصتي» خلال الأسبوع القادم.`
    : `نُفّذت ورشة «البوصلة التربوية» في ${body.schoolName || 'المدرسة'} بقيادة أ. ${body.presenterName || 'المدرّبة'} بمشاركة ${body.totalParticipants || 0} معلمة، ولا تزال بيانات المقارنة المزدوجة قيد الاستكمال${body.satisfactionAvg ? ` مع متوسط رضا ${body.satisfactionAvg} من ٥` : ''}.`;

  return c.json({ source: 'smart-local', summary: fallbackSummary });
});

aiRoutes.post('/ask', async (c) => {
  const body = await c.req.json<{ question?: string; stage?: string }>().catch(() => null);
  if (!body || typeof body !== 'object') {
    return c.json({ error: 'بيانات الطلب غير صالحة.' }, 400);
  }
  const question = (body.question || '').trim();
  if (!question) return c.json({ error: 'يرجى كتابة سؤالك أولًا.' }, 400);

  const stage = (body.stage || 'عام').trim();

  // Strictly block revealing answers or giveaway hints during pre/post assessments
  if (stage === 'pre') {
    return c.json({
      source: 'smart-local',
      answer:
        'أثناء القياس القبلي لا يمكنني كشف الإجابات أو التلميح إليها حفاظًا على صدق قياس الأثر. آلية الإجابة: اقرئي كل موقف تربوي بهدوء، اختاري بديلًا واحدًا لكل سؤال من الأسئلة الأربعة، ثم اضغطي «إرسال الإجابات». وتظهر الشروح التربوية بعد إتمام القياس البعدي، ولا تؤثر الدرجة إطلاقًا على استحقاق شهادة الحضور.',
    });
  }
  if (stage === 'post') {
    return c.json({
      source: 'smart-local',
      answer:
        'أثناء القياس البعدي لا يمكنني كشف الإجابات أو التلميح إليها حفاظًا على صدق قياس الأثر. آلية الإجابة: اختاري بديلًا واحدًا لكل سؤال من الأسئلة الأربعة ثم اضغطي «إرسال الإجابات» لتظهر لكِ النتيجة والشروح التربوية مباشرة، ولا تؤثر الدرجة إطلاقًا على استحقاق شهادة الحضور.',
    });
  }

  const systemPrompt =
    'أنتِ «بوصلة AI»، مساعدة تربوية سعودية ذكية داخل ورشة «البوصلة التربوية: أسرار إدارة الوقت والصف». أجيبي بالعربية الفصحى الودودة بصيغة المؤنث في ٣ أسطر عملية ومباشرة (بحد أقصى ٧٥ كلمة). التزمي بالقواعد التالية بدقة: (١) فرّقي بين «دليل تحقق الهدف التعليمي» (مثل بطاقة خروج فردية في دقيقتين) وبين «التحقق من الشهادة عبر QR»، (٢) الشروح التربوية للقياس تظهر بعد القياس البعدي فقط والدرجة لا تؤثر على استحقاق الشهادة، (٣) عند السؤال عن توزيع زمن الحصة التزمي بالفئات السبع: (التمهيد، النمذجة، التدريب الموجه، التطبيق المستقل، الغلق والتحقق، الانتقالات، الهامش المرن) مثل [3, 7, 9, 11, 5, 3, 2] لـ40 دقيقة أو [4, 8, 10, 12, 5, 3, 3] لـ45 دقيقة.';
  const userPrompt = `المرحلة الحالية: ${stage}\nسؤال المعلمة: ${question}`;

  const text = await runWorkersAI(c, systemPrompt, userPrompt, 0.4, 260);
  if (text) {
    return c.json({ source: 'workers-ai', answer: text });
  }

  return c.json({ source: 'smart-local', answer: answerQuestionLocally(question, stage) });
});
