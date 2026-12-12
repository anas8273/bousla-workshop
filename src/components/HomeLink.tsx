import { Link, type LinkProps } from 'react-router-dom';
import { lobbyState } from '../lib/navigation';

type Props = Omit<LinkProps, 'to' | 'state'> & { school?: string };

export function HomeLink({ school, children, className = '', ...props }: Props) {
  const label = school ? 'العودة إلى افتتاحية المدرسة' : 'العودة إلى الصفحة الرئيسية';
  return (
    <Link to={school ? '/s/' + encodeURIComponent(school) : '/'} state={school ? null : lobbyState}
      aria-label={label} title={label} className={'bousla-home ' + className} {...props}>
      {children}
    </Link>
  );
}
