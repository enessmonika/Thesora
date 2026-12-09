export default function PageHeader({ eyebrow, title, description }) {
  return (
    <header className="max-w-3xl">
      {eyebrow && (
        <p className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-gold-600">
          {eyebrow}
        </p>
      )}
      <h1 className="font-serif text-3xl font-bold tracking-tight text-brand-900 sm:text-4xl">
        {title}
      </h1>
      {description && (
        <p className="mt-3 text-sm leading-relaxed text-brand-600 sm:text-base">
          {description}
        </p>
      )}
    </header>
  )
}
