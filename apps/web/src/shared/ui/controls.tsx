import type { ComponentProps } from 'react';

export function Button({ className = '', type = 'button', ...props }: ComponentProps<'button'>) {
  return (
    <button
      type={type}
      className={`control cursor-pointer px-4 hover:bg-ink hover:text-paper disabled:opacity-50 ${className}`}
      {...props}
    />
  );
}

export function Input({ className = '', ...props }: ComponentProps<'input'>) {
  return <input className={`control w-full px-3 py-2 leading-normal ${className}`} {...props} />;
}

export function Checkbox({ className = '', ...props }: Omit<ComponentProps<'input'>, 'type'>) {
  return <input type="checkbox" className={`shared-checkbox ${className}`} {...props} />;
}
