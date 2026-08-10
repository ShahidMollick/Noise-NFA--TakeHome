export function PageHeader({
  title,
  lede,
  aside,
}: {
  title: string;
  lede: string;
  aside?: React.ReactNode;
}) {
  return (
    <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div className="max-w-2xl">
        <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
        <p className="muted mt-1 text-sm">{lede}</p>
      </div>
      {aside}
    </header>
  );
}

export function Section({
  title,
  lede,
  children,
  aside,
}: {
  title: string;
  lede?: string;
  children: React.ReactNode;
  aside?: React.ReactNode;
}) {
  return (
    <section className="panel p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold">{title}</h2>
          {lede && <p className="muted mt-1 max-w-xl text-xs">{lede}</p>}
        </div>
        {aside}
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}
