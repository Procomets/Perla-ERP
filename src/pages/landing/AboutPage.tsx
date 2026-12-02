import React, { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Factory, MapPin, Workflow } from 'lucide-react';
import { PublicLayout, PublicPageProps } from './PublicLayout';
import perlaFactoryExterior from '../../assets/perla-factory-exterior.jpg';

export const AboutPage: React.FC<PublicPageProps> = ({
  onOpenLogin,
  onNavigateErp,
  isLoggedIn
}) => {
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  return (
    <PublicLayout
      activePage="about"
      onOpenLogin={onOpenLogin}
      onNavigateErp={onNavigateErp}
      isLoggedIn={isLoggedIn}
    >
      {/* Primary About Section */}
      <section className="pt-12 sm:pt-16 pb-20 sm:pb-24 px-8 sm:px-12 lg:px-6 max-w-[1400px] mx-auto border-b border-slate-200">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
          <div className="lg:col-span-4">
            <h1 className="text-4xl sm:text-5xl font-medium tracking-tight mb-6">About Perla</h1>
            <div className="aspect-[4/3] bg-slate-100 mb-6 overflow-hidden">
              <img
                src="/factory-bg.jpg"
                alt="Perla Processing Floor"
                loading="lazy"
                decoding="async"
                className="w-full h-full object-cover grayscale opacity-90"
              />
            </div>
            <div className="grid grid-cols-3 gap-4 text-center border-t border-b border-slate-200 py-6">
              <div>
                <div className="text-xl font-bold">100%</div>
                <div className="text-[10px] text-slate-500 uppercase tracking-wider mt-1">
                  Quality Fastness
                </div>
              </div>
              <div className="border-l border-slate-200">
                <div className="text-xl font-bold">5M+</div>
                <div className="text-[10px] text-slate-500 uppercase tracking-wider mt-1">
                  Pcs Processed
                </div>
              </div>
              <div className="border-l border-slate-200">
                <div className="text-xl font-bold">98%+</div>
                <div className="text-[10px] text-slate-500 uppercase tracking-wider mt-1">
                  On-time delivery
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-8 flex flex-col justify-between">
            <div>
              <p className="text-xl sm:text-2xl text-slate-600 font-light leading-relaxed max-w-2xl">
                Discover how to unlock unparalleled operational efficiency. Achieve significant cost savings, and make smarter, data-driven business decisions that propel your textile organization forward.
              </p>
            </div>
            <div className="aspect-video bg-slate-100 mt-12 overflow-hidden rounded-lg">
              <img
                src={perlaFactoryExterior}
                alt="Perla Textiles Processor Facility"
                loading="lazy"
                decoding="async"
                className="w-full h-full object-cover grayscale opacity-90"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Processing Focus & Facility Principles */}
      <section className="py-16 sm:py-20 px-8 sm:px-12 lg:px-6 max-w-[1400px] mx-auto border-b border-slate-200">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 mb-14">
          <div className="lg:col-span-5">
            <h2 className="text-3xl sm:text-4xl font-medium tracking-tight text-slate-900 leading-tight">
              Built for Consistent Fabric & Garment Processing
            </h2>
          </div>
          <div className="lg:col-span-7 space-y-4 text-sm sm:text-base text-slate-600 leading-relaxed">
            <p>
              Perla Textiles Processor delivers precision garment and fabric processing powered by modern soft-flow dyeing, eco-conscious chemical recipes, and reliable end-to-end production tracking.
            </p>
            <p>
              Operating from Thirumudivakkam, Chennai, our facility combines standardized processing methods, strict attention to customer specifications, and coordinated dispatch workflows to keep every batch consistent and on schedule.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-6 sm:p-7">
            <Factory className="w-6 h-6 text-[#1C2B4B] mb-4" />
            <h3 className="text-base font-semibold text-slate-900 mb-2">Facility Readiness</h3>
            <p className="text-xs sm:text-sm text-slate-500 leading-relaxed">
              Structured washing, dyeing, and finishing operations organized in Thirumudivakkam, Tamil Nadu to support dependable turnaround across orders.
            </p>
          </div>

          <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-6 sm:p-7">
            <Workflow className="w-6 h-6 text-[#1C2B4B] mb-4" />
            <h3 className="text-base font-semibold text-slate-900 mb-2">Process Consistency</h3>
            <p className="text-xs sm:text-sm text-slate-500 leading-relaxed">
              Controlled chemical recipes, shade verification, and batch tracking from fabric inward inspection through final finishing.
            </p>
          </div>

          <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-6 sm:p-7">
            <CheckCircle2 className="w-6 h-6 text-[#1C2B4B] mb-4" />
            <h3 className="text-base font-semibold text-slate-900 mb-2">Customer Commitment</h3>
            <p className="text-xs sm:text-sm text-slate-500 leading-relaxed">
              Every requirement is handled around exact shade, feel, quality fastness, and delivery expectations.
            </p>
          </div>
        </div>
      </section>

      {/* Location & Next Steps */}
      <section className="py-16 sm:py-20 px-8 sm:px-12 lg:px-6 max-w-[1400px] mx-auto">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-8">
          <div className="space-y-3 max-w-2xl">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#1C2B4B]">
              <MapPin className="w-4 h-4" />
              <span>Thirumudivakkam, Chennai, Tamil Nadu 600132</span>
            </div>
            <p className="text-xl sm:text-2xl font-medium tracking-tight text-slate-900 leading-snug">
              "Every fabric deserves attention. Every process deserves precision. Every customer deserves our commitment."
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <Link
              to="/#contact"
              className="px-6 py-3 rounded-full bg-black hover:bg-neutral-800 text-white text-xs font-bold uppercase tracking-wider transition inline-flex items-center gap-2"
            >
              <span>Send Enquiry</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
            <Link
              to="/#services"
              className="px-6 py-3 rounded-full border border-slate-300 hover:border-[#1C2B4B] text-slate-800 text-xs font-semibold tracking-wide transition"
            >
              Explore Operations
            </Link>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
};
