/**
 * The Abroad! wordmark. The dot of the "!" is a map pin.
 * Sized by the surrounding font-size.
 */
export function Logo() {
  return (
    <span className="logo" role="img" aria-label="Abroad!">
      <span aria-hidden="true">Abroad</span>
      <svg aria-hidden="true" viewBox="0 0 26 73" className="logo-bang">
        {/* Stem of the exclamation mark */}
        <path
          d="M5.2 6.5A6.5 6.5 0 0 1 11.7 0h2.6a6.5 6.5 0 0 1 6.5 6.9l-1.9 30.6a5.9 5.9 0 0 1-11.8 0Z"
          fill="currentColor"
        />
        {/* Dot: a map pin, point down */}
        <path
          d="M13 48A10 10 0 0 0 3 58c0 6 6.5 11.2 9 12.9a1.8 1.8 0 0 0 2 0c2.5-1.7 9-6.9 9-12.9A10 10 0 0 0 13 48Z"
          fill="var(--coral)"
        />
        <circle cx="13" cy="58" r="3.4" fill="var(--paper)" />
      </svg>
    </span>
  );
}
