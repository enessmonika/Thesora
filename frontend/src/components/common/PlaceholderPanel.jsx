import { CheckIcon } from './icons.jsx'

export default function PlaceholderPanel({ title, description, items = [] }) {
  return (
    <section className="overflow-hidden rounded-2xl border border-brand-100 bg-white">
      <div className="border-b border-brand-100 bg-brand-900 px-6 py-8 text-white sm:px-8">
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-gold-200/90">
          Informasi
        </p>
        <h2 className="mt-3 font-serif text-2xl font-bold tracking-tight sm:text-3xl">
          {title}
        </h2>
        {description ? (
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-brand-100 sm:text-base">
            {description}
          </p>
        ) : null}
      </div>

      {items.length > 0 && (
        <div className="grid gap-4 px-6 py-6 sm:grid-cols-2 sm:px-8">
          {items.map((item) => (
            <div
              key={item}
              className="flex items-start gap-3 border border-brand-100 bg-brand-50/40 px-4 py-3"
            >
              <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-brand-900 text-gold-100">
                <CheckIcon className="size-3.5" />
              </span>
              <p className="text-sm leading-relaxed text-brand-700">{item}</p>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
