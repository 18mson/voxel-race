'use client';

export default function CountdownSprite({ value }: { value: number }) {
  const key = value <= 0 ? 0 : value >= 3 ? 3 : Math.round(value);
  const label = key === 0 ? 'GO!' : String(key);
  const litCount = key === 3 ? 1 : key === 2 ? 2 : 3;
  const stateClass =
    key === 0
      ? 'is-go'
      : key === 1
        ? 'is-one'
        : key === 2
          ? 'is-two'
          : 'is-three';

  return (
    <div key={key} className={`countdown-px-wrap ${stateClass}`}>
      <div className="countdown-px-housing" aria-hidden="true">
        <span className="countdown-px-outline" />
        <span className="countdown-px-bevel" />
        <span className="countdown-px-fill" />
        <div className="countdown-px-checker countdown-px-checker--top" />
        <div className="countdown-px-inner">
          <div className="countdown-px-lights">
            {[0, 1, 2].map((idx) => (
              <span
                key={idx}
                className={`countdown-px-bulb ${idx < litCount ? 'is-lit' : ''}`}
              />
            ))}
          </div>
          <div className="countdown-px-value">{label}</div>
        </div>
        <div className="countdown-px-checker countdown-px-checker--bottom" />
      </div>
      <span className="sr-only">{label}</span>
    </div>
  );
}
