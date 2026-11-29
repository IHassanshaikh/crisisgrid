import Link from 'next/link';

export default function NotFound() {
  return (
    <main id="main" className="mx-auto max-w-md p-8 text-center">
      <p className="text-sm font-semibold text-accent">404</p>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight text-ink">Page not found</h1>
      <p className="mt-2 text-sm text-ink-2">The address may be wrong, or the page may have moved.</p>
      <Link href="/" className="mt-4 inline-flex h-10 items-center rounded-md bg-accent px-4 text-sm font-medium text-white">
        Back to CrisisGrid
      </Link>
    </main>
  );
}
