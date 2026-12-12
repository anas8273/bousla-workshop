import { HomeLink } from './HomeLink';
import React from 'react';
import { Globe, Mail } from 'lucide-react';

/**
 * Verified official links & circular medallion brand mark for «منصة الترقية الإلكترونية | Upgrade».
 * Rendered ONLY on public/commercial platform views (Landing, Demo Preview `/s/demo`,
 * Certificate Verification, and Owner Portal) — NEVER on isolated paid White-Label school routes.
 */
const WHATSAPP_ORDER_TEXT = encodeURIComponent(
  'السلام عليكم، أرغب في طلب نسخة مخصّصة من ورشة «البوصلة التربوية – أسرار إدارة الوقت والصف» باسم مدرستنا، وأودّ معرفة التفاصيل وطريقة الاشتراك.'
);

const UPGRADE_WHATSAPP_NUMBERS = [
  {
    id: 'wa1',
    display: '054 759 7535',
    href: `https://wa.me/966547597535?text=${WHATSAPP_ORDER_TEXT}`,
  },
  {
    id: 'wa2',
    display: '053 323 4429',
    href: `https://wa.me/966533234429?text=${WHATSAPP_ORDER_TEXT}`,
  },
] as const;

const SOCIAL_PATHS = {
  whatsapp:
    'M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z',
  telegram:
    'M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z',
  instagram:
    'M7.0301.084c-1.2768.0602-2.1487.264-2.911.5634-.7888.3075-1.4575.72-2.1228 1.3877-.6652.6677-1.075 1.3368-1.3802 2.127-.2954.7638-.4956 1.6365-.552 2.914-.0564 1.2775-.0689 1.6882-.0626 4.947.0062 3.2586.0206 3.6671.0825 4.9473.061 1.2765.264 2.1482.5635 2.9107.308.7889.72 1.4573 1.388 2.1228.6679.6655 1.3365 1.0743 2.1285 1.38.7632.295 1.6361.4961 2.9134.552 1.2773.056 1.6884.069 4.9462.0627 3.2578-.0062 3.668-.0207 4.9478-.0814 1.28-.0607 2.147-.2652 2.9098-.5633.7889-.3086 1.4578-.72 2.1228-1.3881.665-.6682 1.0745-1.3378 1.3795-2.1284.2957-.7632.4966-1.636.552-2.9124.056-1.2809.0692-1.6898.063-4.948-.0063-3.2583-.021-3.6668-.0817-4.9465-.0607-1.2797-.264-2.1487-.5633-2.9117-.3084-.7889-.72-1.4568-1.3876-2.1228C21.2982 1.33 20.628.9208 19.8378.6165 19.074.321 18.2017.1197 16.9244.0645 15.6471.0093 15.236-.005 11.977.0014 8.718.0076 8.31.0215 7.0301.0839m.1402 21.6932c-1.17-.0509-1.8053-.2453-2.2287-.408-.5606-.216-.96-.4771-1.3819-.895-.422-.4178-.6811-.8186-.9-1.378-.1644-.4234-.3624-1.058-.4171-2.228-.0595-1.2645-.072-1.6442-.079-4.848-.007-3.2037.0053-3.583.0607-4.848.05-1.169.2456-1.805.408-2.2282.216-.5613.4762-.96.895-1.3816.4188-.4217.8184-.6814 1.3783-.9003.423-.1651 1.0575-.3614 2.227-.4171 1.2655-.06 1.6447-.072 4.848-.079 3.2033-.007 3.5835.005 4.8495.0608 1.169.0508 1.8053.2445 2.228.408.5608.216.96.4754 1.3816.895.4217.4194.6816.8176.9005 1.3787.1653.4217.3617 1.056.4169 2.2263.0602 1.2655.0739 1.645.0796 4.848.0058 3.203-.0055 3.5834-.061 4.848-.051 1.17-.245 1.8055-.408 2.2294-.216.5604-.4763.96-.8954 1.3814-.419.4215-.8181.6811-1.3783.9-.4224.1649-1.0577.3617-2.2262.4174-1.2656.0595-1.6448.072-4.8493.079-3.2045.007-3.5825-.006-4.848-.0608M16.953 5.5864A1.44 1.44 0 1 0 18.39 4.144a1.44 1.44 0 0 0-1.437 1.4424M5.8385 12.012c.0067 3.4032 2.7706 6.1557 6.173 6.1493 3.4026-.0065 6.157-2.7701 6.1506-6.1733-.0065-3.4032-2.771-6.1565-6.174-6.1498-3.403.0067-6.156 2.771-6.1496 6.1738M8 12.0077a4 4 0 1 1 4.008 3.9921A3.9996 3.9996 0 0 1 8 12.0077',
  tiktok:
    'M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z',
  youtube:
    'M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z',
  facebook:
    'M9.101 23.691v-7.98H6.627v-3.667h2.474v-1.58c0-4.085 1.848-5.978 5.858-5.978.401 0 .955.042 1.468.103a8.68 8.68 0 0 1 1.141.195v3.325a8.623 8.623 0 0 0-.653-.036 26.805 26.805 0 0 0-.733-.009c-.707 0-1.259.096-1.675.309a1.686 1.686 0 0 0-.679.622c-.258.42-.374.995-.374 1.752v1.297h3.919l-.386 2.103-.287 1.564h-3.246v8.245C19.396 23.238 24 18.179 24 12.044c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.628 3.874 10.35 9.101 11.647Z',
} as const;

const UPGRADE_SOCIAL_LINKS = [
  {
    id: 'telegram',
    label: 'تيليجرام منصة الترقية الإلكترونية',
    href: 'https://t.me/upgrade_sa_academic',
    path: SOCIAL_PATHS.telegram,
  },
  {
    id: 'instagram',
    label: 'إنستغرام منصة الترقية الإلكترونية',
    href: 'https://www.instagram.com/upgrade.sa_academic/',
    path: SOCIAL_PATHS.instagram,
  },
  {
    id: 'tiktok',
    label: 'تيك توك منصة الترقية الإلكترونية',
    href: 'https://www.tiktok.com/@upgrade.sa_academic',
    path: SOCIAL_PATHS.tiktok,
  },
  {
    id: 'youtube',
    label: 'يوتيوب منصة الترقية الإلكترونية',
    href: 'https://youtube.com/@upgradingeducationplatform',
    path: SOCIAL_PATHS.youtube,
  },
  {
    id: 'facebook',
    label: 'فيسبوك منصة الترقية الإلكترونية',
    href: 'https://www.facebook.com/p/Upgrading-Education-Platform-100083515926426/',
    path: SOCIAL_PATHS.facebook,
  },
] as const;

function toArabicDigits(num: number): string {
  const map = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  return String(num).replace(/\d/g, (d) => map[Number(d)] ?? d);
}

interface PublicPlatformFooterProps {
  flushTop?: boolean;
}

export const PublicPlatformFooter: React.FC<PublicPlatformFooterProps> = ({ flushTop = false }) => {
  const yearAr = toArabicDigits(new Date().getFullYear());

  return (
    <footer
      data-testid="public-platform-footer"
      className={`no-print relative z-10 ${flushTop ? 'mt-0' : 'mt-10'} w-full border-t border-[#DCE5F2] bg-white/90 backdrop-blur-xl`}
    >
      {/* Luminous Sunlit Pearl top hairline */}
      <div
        aria-hidden="true"
        className="h-0.5 w-full bg-gradient-to-l from-[#2553EB] via-[#0D9488] to-[#D97706] opacity-75"
      />

      <div className="mx-auto max-w-6xl px-4 py-6 sm:py-7 space-y-5">
        {/* Row 1: Circular Medallion Upgrade Logo (object-contain, zero clipping) + Credit + WhatsApp School Order */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="flex items-center gap-3.5">
            <HomeLink aria-label="شعار منصة الترقية، العودة إلى الرئيسية" className="flex h-[58px] w-[58px] shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-[#0D9488]/70 bg-white p-[7px] shadow-[0_0_20px_rgba(13,148,136,0.18),0_8px_20px_-6px_rgba(15,29,74,0.16)]">
              <img
                src="/media/upgrade-logo.png"
                alt="شعار منصة الترقية الإلكترونية Upgrade"
                width={58}
                height={58}
                loading="lazy"
                decoding="async"
                className="block h-full w-full object-contain"
              />
            </HomeLink>
            <div className="leading-snug">
              <span className="block text-[11.5px] font-bold text-[#0D9488]">تصميم وتنفيذ وإنتاج</span>
              <span className="block text-[15px] sm:text-base font-bold text-[#0F1D4A]">
                منصة الترقية الإلكترونية{' '}
                <span className="text-[#94A3B8]" aria-hidden="true">
                  |
                </span>{' '}
                <bdi dir="ltr" lang="en" className="text-[#2553EB]">
                  Upgrade
                </bdi>
              </span>
            </div>
          </div>

          <div className="flex flex-col items-start md:items-end gap-2.5">
            <span className="text-base sm:text-lg font-extrabold text-[#0F1D4A]">
              لطلب نسخة خاصة لمدرستكِ:
            </span>
            <div className="flex flex-wrap items-center gap-3">
              {UPGRADE_WHATSAPP_NUMBERS.map((wa) => (
                <a
                  key={wa.id}
                  href={wa.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`لطلب نسخة لمدرستكِ عبر واتساب ${wa.display}`}
                  className="inline-flex min-h-[46px] items-center gap-2.5 rounded-full bg-gradient-to-l from-emerald-600 to-teal-600 px-5 py-2.5 text-sm sm:text-base font-extrabold text-white shadow-md shadow-emerald-600/25 transition hover:-translate-y-0.5 hover:shadow-lg"
                >
                  <svg viewBox="0 0 24 24" width={18} height={18} fill="currentColor" aria-hidden="true">
                    <path d={SOCIAL_PATHS.whatsapp} />
                  </svg>
                  <bdi dir="ltr">{wa.display}</bdi>
                </a>
              ))}
            </div>
          </div>
        </div>

        <div className="h-px w-full bg-gradient-to-l from-transparent via-[#DCE5F2] to-transparent" />

        {/* Row 2: Official Channels + Copyright Notice */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <nav aria-label="قنوات التواصل لمنصة الترقية الإلكترونية" className="flex flex-wrap items-center gap-2">
            {UPGRADE_SOCIAL_LINKS.map((item) => (
              <a
                key={item.id}
                href={item.href}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={item.label}
                title={item.label}
                className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#DCE5F2] bg-[#F8FBFF] text-[#4B5D8A] transition hover:-translate-y-0.5 hover:border-[#2553EB] hover:bg-[#EBF3FF] hover:text-[#2553EB]"
              >
                <svg viewBox="0 0 24 24" width={17} height={17} fill="currentColor" aria-hidden="true">
                  <path d={item.path} />
                </svg>
              </a>
            ))}

            <a
              href="https://sites.google.com/view/upgrade-ex"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="الموقع الإلكتروني لمنصة الترقية الإلكترونية"
              title="الموقع الإلكتروني لمنصة الترقية الإلكترونية"
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#DCE5F2] bg-[#F8FBFF] text-[#4B5D8A] transition hover:-translate-y-0.5 hover:border-[#2553EB] hover:bg-[#EBF3FF] hover:text-[#2553EB]"
            >
              <Globe className="h-4 w-4" aria-hidden="true" />
            </a>

            <a
              href="mailto:upgrade.sa.academic@gmail.com"
              aria-label="البريد الإلكتروني لمنصة الترقية الإلكترونية"
              title="البريد الإلكتروني لمنصة الترقية الإلكترونية"
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#DCE5F2] bg-[#F8FBFF] text-[#4B5D8A] transition hover:-translate-y-0.5 hover:border-[#2553EB] hover:bg-[#EBF3FF] hover:text-[#2553EB]"
            >
              <Mail className="h-4 w-4" aria-hidden="true" />
            </a>
          </nav>

          <p className="text-xs leading-relaxed text-[#526591]">
            © {yearAr} جميع الحقوق محفوظة لـ{' '}
            <strong className="font-bold text-[#0F1D4A]">منصة الترقية الإلكترونية</strong> • ورشة «البوصلة
            التربوية – أسرار إدارة الوقت والصف»
          </p>
        </div>
      </div>
    </footer>
  );
};

export default PublicPlatformFooter;
