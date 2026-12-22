import type { ComponentProps } from 'react';

type SelectProps = Omit<ComponentProps<'select'>, 'multiple' | 'size'>;

export function Select({ className = '', ...props }: SelectProps) {
  return (
    <span className={`relative inline-grid max-w-full ${className}`}>
      <select
        {...props}
        className="shared-select control h-11 w-full cursor-pointer appearance-none bg-paper pr-11 pl-3 leading-[2.75rem] hover:border-accent disabled:cursor-default disabled:opacity-50"
      />
      <svg
        aria-hidden="true"
        viewBox="0 0 16 16"
        fill="none"
        className="pointer-events-none absolute inset-y-0 right-4 my-auto size-4 text-accent"
      >
        <path
          d="m4 6 4 4 4-4"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}
