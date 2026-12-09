import { useState } from 'react'
import { EyeIcon, EyeOffIcon } from './icons.jsx'

export default function PasswordInput({
  id,
  name,
  value,
  onChange,
  placeholder,
  autoComplete,
  disabled = false,
  required = false,
  className = '',
  inputClassName = '',
  leftIcon = null,
}) {
  const [visible, setVisible] = useState(false)

  return (
    <div className={`relative ${className}`}>
      {leftIcon ? (
        <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-brand-500">
          {leftIcon}
        </span>
      ) : null}
      <input
        id={id}
        name={name}
        type={visible ? 'text' : 'password'}
        autoComplete={autoComplete}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        disabled={disabled}
        required={required}
        className={`${inputClassName || 'w-full rounded-lg border border-brand-200 bg-white px-4 py-3 pr-12 text-sm text-brand-900 placeholder:text-brand-400 focus:border-brand-500'} ${leftIcon ? 'pl-11' : ''} ${!inputClassName && !leftIcon ? '' : ''}`.trim()}
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        disabled={disabled}
        className="absolute inset-y-0 right-0 flex items-center px-3 text-brand-500 transition hover:text-brand-700 disabled:cursor-not-allowed disabled:opacity-60"
        aria-label={visible ? 'Sembunyikan password' : 'Tampilkan password'}
        aria-pressed={visible}
        title={visible ? 'Sembunyikan password' : 'Tampilkan password'}
      >
        {visible ? <EyeOffIcon className="size-5" /> : <EyeIcon className="size-5" />}
      </button>
    </div>
  )
}
