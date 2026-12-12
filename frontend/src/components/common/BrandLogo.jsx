import { Link } from 'react-router-dom'

export default function BrandLogo({
  compact = false,
  to = '/',
  href,
  className = '',
  titleClassName = 'text-brand-900',
  subtitleClassName = 'text-brand-500',
  markClassName = '',
}) {
  const content = (
    <img
      src="/images/thesora-hero-logo-transparent.png"
      alt="Thesora"
      className={`h-12 w-auto max-w-[240px] object-contain ${markClassName}`.trim()}
      draggable="false"
      decoding="async"
    />
  )

  const sharedClassName = `group inline-flex items-center gap-3 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-gold-400 ${className}`.trim()

  if (href) {
    return (
      <a href={href} className={sharedClassName} aria-label="Thesora - kembali ke beranda">
        {content}
      </a>
    )
  }

  return (
    <Link to={to} className={sharedClassName} aria-label="Thesora - kembali ke beranda">
      {content}
    </Link>
  )
}
