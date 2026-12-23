/** "1 Plot": the panel's three steps, in the order they are done. */
export function StepHeading({ n, children }: { n: number; children: string }) {
  return (
    <h2>
      <span className="step-n" aria-hidden="true">
        {n}
      </span>{' '}
      {children}
    </h2>
  );
}
