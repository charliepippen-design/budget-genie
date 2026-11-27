import { ArrowRight, Lock } from 'lucide-react';
import { BRAND_NAME } from '@/lib/brand';
import { CONSULTATION_SITE_NAME, CONSULTATION_SITE_URL } from '@/lib/access-gate';

// Shown instead of the whole app while the tool is closed to the public (see lib/access-gate.ts).
// It has no link into the tool and renders without the router, sign-in or any stored plan.
export default function AccessGate() {
  return (
    <main className="min-h-screen bg-slate-950 flex flex-col items-center justify-center px-6 py-16 text-center">
      <div className="w-20 h-20 rounded-full border border-slate-800 bg-slate-900 flex items-center justify-center mb-8">
        <Lock className="h-8 w-8 text-indigo-400" aria-hidden="true" />
      </div>

      <p className="text-sm font-medium uppercase tracking-widest text-indigo-400 mb-4">
        {BRAND_NAME}
      </p>

      <h1 className="text-3xl md:text-5xl font-bold text-white tracking-tight mb-5 max-w-2xl">
        Available on request
      </h1>

      <p className="text-lg text-slate-400 max-w-xl mb-10 leading-8">
        {BRAND_NAME} is not open to the public. It is offered to companies that ask for a
        consultation on {CONSULTATION_SITE_NAME}.
      </p>

      <a
        href={CONSULTATION_SITE_URL}
        className="inline-flex items-center gap-2 rounded-lg bg-white px-6 py-3 text-base font-semibold text-slate-950 hover:bg-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950"
      >
        Ask for a consultation
        <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </a>
    </main>
  );
}
