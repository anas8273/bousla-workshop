import { useState } from 'react';
import { ArrowLeft, Compass } from 'lucide-react';
import { soundEngine } from '../lib/sound';

export const stationTitles = ['حدّدي الوجهة', 'اختاري الأولويات', 'صمّمي زمن الحصة', 'اتّخذي القرار'];
export const ar = (n: number) => n.toLocaleString('ar-SA-u-nu-arab');
const tinyCases = [
  [
    'في درس «الطقس»، ما الذي تريدين رؤيته؟',
    ['وصف مشهد', 'مقارنة مشهدين'],
    [
      'تعرضين مشهدًا لحديقة وقت المطر. تصف الطالبة حال الطقس وتذكر ما رأته في الصورة.',
      'تعرضين الحديقة نفسها صيفًا وشتاءً. تذكر الطالبة فرقًا وتدلّ عليه من الصورتين.',
    ],
  ],
  [
    'معكِ ست دقائق لقراءة نص قصير. من أين تبدئين؟',
    ['قراءة صامتة', 'قراءة ثنائية'],
    [
      'تقرأ كل طالبة وتضع خطًّا تحت عبارة لافتة، ثم تشرح لشريكتها سرّ اختيارها.',
      'تقرأ طالبة وتطرح زميلتها سؤالًا عن النص، ثم تتبادلان الدورين.',
    ],
  ],
  [
    'عشر دقائق لشرح فكرة وتطبيقها. أيّ تقسيم يناسب صفّكِ؟',
    ['شرح ٤ دقائق', 'شرح دقيقتين'],
    [
      'تقدّمين مثالين، ثم تتركين ست دقائق لمحاولة مستقلة.',
      'تقدّمين مثالًا واحدًا، وتكسب الطالبات دقيقتين إضافيتين للتجربة.',
    ],
  ],
  [
    'أنهت مجموعة مهمتها مبكرًا. ماذا تقترحين عليها؟',
    ['سؤال إضافي', 'مراجعة متبادلة'],
    [
      'تبتكر المجموعة سؤالًا له أكثر من حل وتجهّز إجابة لتناقشها مع الصف.',
      'تتبادل كل طالبتين الحلّين، وتذكر كل منهما لزميلتها خطوة أعجبتها وسبب ذلك.',
    ],
  ],
] as const;

export function StationPreview({
  index,
  next,
  enter,
  action,
}: {
  index: number;
  next: () => void;
  enter: () => void;
  action: string;
}) {
  const [choice, choose] = useState<number>();
  const [question, options, responses] = tinyCases[index];
  const talk = choice === 0 ? 4 : 2;
  return (
    <>
      <div className="trialHead">
        <div className={`art art${index}`} aria-hidden="true" />
        <div>
          <b>تجربة قصيرة · {ar(index + 1)} من ٤</b>
          <h3>{question}</h3>
        </div>
      </div>
      <div className="trialOptions">
        {options.map((option, i) => (
          <button
            type="button"
            key={i}
            className="second"
            aria-pressed={choice === i}
            onClick={() => {
              choose(i);
              soundEngine.playTick();
            }}
          >
            {option}
          </button>
        ))}
      </div>
      <div className="trialFeedback" aria-live="polite">
        {choice === undefined ? (
          <p>اختاري أحد المسارين لتري ما يحدث. لا يُحتسب اختياركِ ضمن القياس.</p>
        ) : (
          <div className="response" key={choice}>
            {index === 2 && (
              <div className="splitBar">
                <span style={{ flex: talk }}>
                  <b>شرح</b> {ar(talk)} د
                </span>
                <span style={{ flex: 10 - talk }}>
                  <b>تطبيق</b> {ar(10 - talk)} د
                </span>
              </div>
            )}
            <p>{responses[choice]}</p>
          </div>
        )}
      </div>
      <div className="actions">
        <button type="button" className="btn" onClick={enter}>
          <Compass size={20} />
          {action}
        </button>
        <button type="button" className="link" onClick={next}>
          {index === 3 ? 'المحطة الأولى' : 'المحطة التالية'}
          <ArrowLeft size={18} />
        </button>
      </div>
    </>
  );
}
