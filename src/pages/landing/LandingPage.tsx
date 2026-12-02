import React, { useState, useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import {
  ArrowRight,
  Droplets,
  Palette,
  Settings,
  Sparkles,
  CheckCircle2,
  Factory,
  Cog,
  Boxes,
  Workflow,
  MapPin,
  Check
} from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { PublicLayout, PublicPageProps } from './PublicLayout';
import whyPerlaLightBlue from '../../assets/why-perla-lightblue.jpg';
import qualityConsistencyImg from '../../assets/quality-consistency.jpg';
import qualityDetailImg from '../../assets/quality-detail.jpg';
import qualitySatisfactionImg from '../../assets/quality-satisfaction.jpg';

const RevealText: React.FC<{
  children: React.ReactNode;
  delay?: number;
  className?: string;
}> = ({ children, delay = 0, className = '' }) => {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setVisible(true);
            observer.disconnect();
          }
        });
      },
      { threshold: 0.12, rootMargin: '0px 0px -24px 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      style={{ transitionDelay: `${delay}ms` }}
      className={`perla-reveal ${visible ? 'perla-reveal-visible' : ''} ${className}`}
    >
      {children}
    </div>
  );
};

export const LandingPage: React.FC<PublicPageProps> = ({ onOpenLogin, onNavigateErp, isLoggedIn }) => {
  const { hash } = useLocation();

  useEffect(() => {
    if (hash) {
      const target = document.getElementById(hash.slice(1));
      if (target) {
        target.scrollIntoView({ behavior: 'smooth' });
      }
    }
  }, [hash]);

  const [activeQualityIdx, setActiveQualityIdx] = useState(0);
  const qualityPillars = [
    {
      num: '01',
      title: 'Process Consistency',
      desc: 'Following organized processing methods to maintain consistent results.',
      overlayTitle: 'Standardized Dyeing & Washing Control',
      metric: '100%',
      metricLabel: 'Quality Fastness',
      image: qualityConsistencyImg
    },
    {
      num: '02',
      title: 'Attention to Detail',
      desc: 'Carefully handling fabric requirements throughout processing.',
      overlayTitle: 'Precision Inspection at Every Stage',
      metric: 'Zero',
      metricLabel: 'Compromise Standard',
      image: qualityDetailImg
    },
    {
      num: '03',
      title: 'Customer Satisfaction',
      desc: 'Prioritizing customer specifications and expectations.',
      overlayTitle: 'Tailored to Customer Specifications',
      metric: '98%+',
      metricLabel: 'On-Time Delivery',
      image: qualitySatisfactionImg
    }
  ];
  const activeQuality = qualityPillars[activeQualityIdx] || qualityPillars[0];

  const [enquiryForm, setEnquiryForm] = useState({
    fullName: '',
    companyName: '',
    phone: '',
    email: '',
    service: 'Fabric Washing',
    quantity: '',
    message: ''
  });
  const [enquirySubmitted, setEnquirySubmitted] = useState(false);

  const handleEnquirySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setEnquirySubmitted(true);
    setEnquiryForm({
      fullName: '',
      companyName: '',
      phone: '',
      email: '',
      service: 'Fabric Washing',
      quantity: '',
      message: ''
    });
  };

  return (
    <PublicLayout
      activePage="home"
      onOpenLogin={onOpenLogin}
      onNavigateErp={onNavigateErp}
      isLoggedIn={isLoggedIn}
    >
      {/* Rounded Full-Width Video Hero Container */}
      <section className="px-4 sm:px-6 pb-16 max-w-[1400px] mx-auto">
        <div className="relative">
          <div className="relative w-full h-[calc(100vh-88px)] min-h-[540px] rounded-xl lg:rounded-3xl overflow-hidden bg-slate-950 flex items-end justify-start p-6 sm:p-10 lg:p-12 shadow-xl">
          <video
            src="https://res.cloudinary.com/qym3twvv/video/upload/f_auto,q_auto,w_1280/v1796200805/Final_Perla_video.mp4"
            poster="/poster.jpg"
            preload="metadata"
            autoPlay
            loop
            muted
            playsInline
            className="absolute inset-0 w-full h-full object-cover"
          />

          {/* Bottom-left corner black gradient only (keeps rest of video bright) */}
          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                'radial-gradient(ellipse at 0% 100%, rgba(0, 0, 0, 0.78) 0%, rgba(0, 0, 0, 0.42) 36%, rgba(0, 0, 0, 0) 68%)'
            }}
          />

          {/* Bottom-Left Hero Content */}
          <div className="relative z-10 max-w-2xl text-left text-white space-y-3.5">
            <h1 className="text-4xl sm:text-6xl lg:text-7xl font-black tracking-tight text-white leading-[1.02] uppercase">
              <span
                className="block perla-hero-rise"
                style={{ animationDelay: '80ms' }}
              >
                Perla Textiles
              </span>
              <span
                className="block text-2xl sm:text-4xl lg:text-5xl font-extrabold tracking-wide mt-1 perla-hero-rise"
                style={{ animationDelay: '200ms' }}
              >
                Processor
              </span>
            </h1>

            <p
              className="text-xs sm:text-sm text-white/95 max-w-xl leading-relaxed font-semibold perla-hero-rise"
              style={{ animationDelay: '320ms' }}
            >
              Precision garment and fabric processing powered by modern soft-flow dyeing, eco-conscious chemical recipes, and reliable end-to-end production tracking.
            </p>

            <div
              className="pt-1.5 flex flex-wrap items-center justify-start gap-3 perla-hero-rise"
              style={{ animationDelay: '440ms' }}
            >
              <button
                type="button"
                onClick={isLoggedIn ? onNavigateErp : onOpenLogin}
                className="px-6 py-2.5 rounded-full bg-white text-slate-950 hover:bg-slate-100 text-xs font-bold tracking-wide transition shadow-md cursor-pointer inline-flex items-center gap-2"
              >
                <span>{isLoggedIn ? 'Go to ERP Dashboard' : 'Login to ERP'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>

              <a
                href="#services"
                className="px-6 py-2.5 rounded-full border border-white/80 text-white hover:bg-white/15 backdrop-blur-xs text-xs font-semibold tracking-wide transition"
              >
                Explore Operations
              </a>
            </div>
          </div>
          </div>

          {/* Bottom-Right Floating Stats Card (Half inside video, half outside below) */}
          <div
            className="hidden lg:block lg:absolute lg:right-12 lg:-bottom-10 z-20 bg-white rounded-2xl shadow-xl border border-slate-200/90 px-8 py-5 perla-hero-rise"
            style={{ animationDelay: '520ms' }}
          >
            <div className="grid grid-cols-3 gap-6 sm:gap-8 text-center">
              <div>
                <div className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">100%</div>
                <div className="text-[10px] sm:text-[11px] font-semibold text-slate-500 uppercase tracking-wider mt-1">
                  Quality Fastness
                </div>
              </div>
              <div className="border-l border-slate-200 pl-6 sm:pl-8">
                <div className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">5M+</div>
                <div className="text-[10px] sm:text-[11px] font-semibold text-slate-500 uppercase tracking-wider mt-1">
                  Pcs Processed
                </div>
              </div>
              <div className="border-l border-slate-200 pl-6 sm:pl-8">
                <div className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">98%+</div>
                <div className="text-[10px] sm:text-[11px] font-semibold text-slate-500 uppercase tracking-wider mt-1">
                  On-Time Delivery
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 03. Our Services */}
      <section id="services" className="py-20 sm:py-24 px-8 sm:px-12 lg:px-6 max-w-[1400px] mx-auto border-b border-slate-200">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-8 mb-16">
          <RevealText>
            <h2 className="text-3xl sm:text-4xl lg:text-5xl font-medium tracking-tight max-w-2xl leading-tight">
              Comprehensive Textile Processing Services
            </h2>
          </RevealText>
          <RevealText delay={120}>
            <p className="text-sm text-slate-500 max-w-md leading-relaxed">
              Perla Textiles Processor provides reliable textile processing solutions designed to meet diverse fabric requirements. From fabric washing and dyeing to specialized processing, we focus on quality, consistency and efficient production.
            </p>
          </RevealText>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
          <RevealText delay={0} className="border-t border-slate-200 pt-6">
            <Droplets className="w-7 h-7 mb-5 text-[#1C2B4B]" />
            <h4 className="text-sm font-bold uppercase tracking-wider mb-3">Fabric Washing</h4>
            <p className="text-sm text-slate-500 leading-relaxed">
              Professional fabric washing services designed to achieve the desired texture, appearance and finish while maintaining fabric quality.
            </p>
          </RevealText>
          <RevealText delay={90} className="border-t border-slate-200 pt-6">
            <Palette className="w-7 h-7 mb-5 text-[#1C2B4B]" />
            <h4 className="text-sm font-bold uppercase tracking-wider mb-3">Fabric Dyeing</h4>
            <p className="text-sm text-slate-500 leading-relaxed">
              Reliable fabric dyeing solutions with attention to colour consistency, shade requirements and processing standards.
            </p>
          </RevealText>
          <RevealText delay={180} className="border-t border-slate-200 pt-6">
            <Settings className="w-7 h-7 mb-5 text-[#1C2B4B]" />
            <h4 className="text-sm font-bold uppercase tracking-wider mb-3">Textile Processing</h4>
            <p className="text-sm text-slate-500 leading-relaxed">
              End-to-end textile processing solutions tailored to customer specifications, fabric types and production requirements.
            </p>
          </RevealText>
          <RevealText delay={270} className="border-t border-slate-200 pt-6">
            <Sparkles className="w-7 h-7 mb-5 text-[#1C2B4B]" />
            <h4 className="text-sm font-bold uppercase tracking-wider mb-3">Fabric Finishing</h4>
            <p className="text-sm text-slate-500 leading-relaxed">
              Carefully managed finishing processes to enhance fabric appearance, feel and overall quality.
            </p>
          </RevealText>
        </div>
      </section>

      {/* Why Choose Perla */}
      <section id="why-perla" className="py-20 sm:py-24 px-8 sm:px-12 lg:px-6 max-w-[1400px] mx-auto">
        <RevealText className="mb-12 max-w-xl">
          <h2 className="text-3xl sm:text-4xl lg:text-5xl font-medium tracking-tight text-slate-900 leading-[1.08]">
            Why Businesses Choose
            <span className="block text-slate-400 mt-1">
              Perla Textiles Processor
            </span>
          </h2>
        </RevealText>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {/* Card 1: Light Card with Icon & Stat */}
          <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-6 sm:p-7 flex flex-col justify-between min-h-[300px] sm:min-h-[330px]">
            <div>
              <div className="flex items-start justify-between gap-4 mb-4">
                <h4 className="text-lg sm:text-xl font-medium tracking-tight text-slate-900 leading-snug">
                  Cost-Effective
                  <span className="block">Processing</span>
                </h4>
                <div className="w-10 h-10 rounded-full bg-white border border-slate-200/80 shadow-2xs flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-4 h-4 text-[#1C2B4B]" />
                </div>
              </div>
              <p className="text-xs sm:text-sm text-slate-500 leading-relaxed max-w-xs">
                Efficient resource management and streamlined operations help reduce unnecessary processing costs.
              </p>
            </div>

            <div className="flex items-baseline gap-3 pt-8">
              <span className="text-4xl font-semibold tracking-tight text-slate-900">100%</span>
              <div className="text-xs font-medium text-slate-500 leading-tight">
                Consistent
                <span className="block">Quality.</span>
              </div>
            </div>
          </div>

          {/* Card 2: Ultra-Realistic Light-Blue Textile Visual Card */}
          <div className="relative rounded-2xl overflow-hidden bg-sky-200 text-white p-6 sm:p-7 flex flex-col justify-between min-h-[300px] sm:min-h-[330px] shadow-xs">
            <img
              src={whyPerlaLightBlue}
              alt="Light blue woven fabric textile finishing"
              loading="lazy"
              decoding="async"
              className="absolute inset-0 w-full h-full object-cover"
            />
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                background:
                  'linear-gradient(180deg, rgba(28, 43, 75, 0.34) 0%, rgba(28, 43, 75, 0.10) 58%, rgba(28, 43, 75, 0) 100%)'
              }}
            />

            <div className="relative z-10 max-w-[85%]">
              <h4 className="text-lg sm:text-xl font-medium tracking-tight text-white leading-snug mb-3 drop-shadow-2xs">
                Customer-Focused
                <span className="block">Approach</span>
              </h4>
              <p className="text-xs sm:text-sm text-white/95 leading-relaxed drop-shadow-2xs">
                We understand individual customer requirements and provide processing solutions tailored to their fabric and production needs.
              </p>
            </div>

            <div className="relative z-10 pt-8">
              <span className="inline-flex items-center px-3.5 py-1.5 rounded-full bg-white text-slate-800 text-[11px] font-semibold shadow-sm">
                <strong className="font-bold mr-1">5M+</strong> Pcs Processed
              </span>
            </div>
          </div>

          {/* Card 3: Deep Brand Blue Metric & Bar Visual Card */}
          <div className="bg-[#1C2B4B] text-white rounded-2xl p-6 sm:p-7 flex flex-col justify-between min-h-[300px] sm:min-h-[330px] shadow-xs">
            <div>
              <div className="text-4xl font-semibold tracking-tight leading-none">98%+</div>
              <p className="text-xs sm:text-sm text-blue-100/85 leading-relaxed mt-3 max-w-xs">
                Timely delivery backed by organized workflows, consistent quality &amp; process control at every stage.
              </p>
            </div>

            <div className="flex items-end justify-between gap-2.5 h-28 pt-6" aria-hidden="true">
              <div className="flex-1 h-[54%] rounded-lg bg-white" />
              <div className="flex-1 h-[76%] rounded-lg bg-white/20" />
              <div className="flex-1 h-[42%] rounded-lg bg-white" />
              <div className="flex-1 h-[96%] rounded-lg bg-white/20" />
              <div className="flex-1 h-[62%] rounded-lg bg-white" />
              <div className="flex-1 h-[84%] rounded-lg bg-white/20" />
            </div>
          </div>
        </div>
      </section>

      {/* 05. Our Workflow */}
      <section id="workflow" className="bg-[#1C2B4B] text-white py-20 sm:py-24 px-8 sm:px-12 lg:px-6">
        <div className="max-w-[1400px] mx-auto">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-16">
            <RevealText>
              <h2 className="text-3xl sm:text-4xl lg:text-5xl font-medium tracking-tight mb-6 leading-tight">
                A Seamless Textile Processing Workflow
              </h2>
              <p className="text-blue-100/80 text-sm max-w-md mb-10 leading-relaxed">
                Our structured textile processing workflow ensures better coordination, efficient material handling and transparency from order confirmation to final delivery.
              </p>
              <a
                href="#contact"
                className="inline-flex items-center gap-2 bg-white text-[#1C2B4B] text-[11px] font-bold uppercase tracking-wider py-3 px-6 rounded-full hover:bg-slate-100 transition"
              >
                <span>Start an Enquiry</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </a>
            </RevealText>

            <div className="space-y-0">
              <RevealText delay={60} className="flex gap-8 border-b border-blue-800/50 py-6">
                <div className="text-sm font-mono font-bold text-blue-300/70 shrink-0">01</div>
                <div>
                  <h4 className="text-sm font-bold uppercase tracking-wider mb-1.5">Order Confirmation</h4>
                  <p className="text-sm text-blue-100/75 leading-relaxed">
                    We understand customer requirements, confirm fabric specifications and finalize processing details before production begins.
                  </p>
                </div>
              </RevealText>
              <RevealText delay={120} className="flex gap-8 border-b border-blue-800/50 py-6">
                <div className="text-sm font-mono font-bold text-blue-300/70 shrink-0">02</div>
                <div>
                  <h4 className="text-sm font-bold uppercase tracking-wider mb-1.5">Material Inward</h4>
                  <p className="text-sm text-blue-100/75 leading-relaxed">
                    Incoming fabrics are received, recorded and checked against the confirmed purchase or processing order.
                  </p>
                </div>
              </RevealText>
              <RevealText delay={180} className="flex gap-8 border-b border-blue-800/50 py-6">
                <div className="text-sm font-mono font-bold text-blue-300/70 shrink-0">03</div>
                <div>
                  <h4 className="text-sm font-bold uppercase tracking-wider mb-1.5">Textile Processing</h4>
                  <p className="text-sm text-blue-100/75 leading-relaxed">
                    The required washing, dyeing and other processing operations are carried out according to the agreed specifications.
                  </p>
                </div>
              </RevealText>
              <RevealText delay={240} className="flex gap-8 border-b border-blue-800/50 py-6">
                <div className="text-sm font-mono font-bold text-blue-300/70 shrink-0">04</div>
                <div>
                  <h4 className="text-sm font-bold uppercase tracking-wider mb-1.5">Quality Inspection</h4>
                  <p className="text-sm text-blue-100/75 leading-relaxed">
                    Processed fabrics undergo quality checks to ensure they meet the required specifications and customer expectations.
                  </p>
                </div>
              </RevealText>
              <RevealText delay={300} className="flex gap-8 py-6">
                <div className="text-sm font-mono font-bold text-blue-300/70 shrink-0">05</div>
                <div>
                  <h4 className="text-sm font-bold uppercase tracking-wider mb-1.5">Outward &amp; Delivery</h4>
                  <p className="text-sm text-blue-100/75 leading-relaxed">
                    Completed materials are recorded, prepared for dispatch and handed over for delivery within the planned schedule.
                  </p>
                </div>
              </RevealText>
            </div>
          </div>
        </div>
      </section>

      {/* 06. Infrastructure */}
      <section id="infrastructure" className="py-20 sm:py-24 px-8 sm:px-12 lg:px-6 max-w-[1400px] mx-auto border-b border-slate-200">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-8 mb-16">
          <RevealText>
            <h2 className="text-3xl sm:text-4xl lg:text-5xl font-medium tracking-tight max-w-2xl leading-tight">
              Infrastructure Built for Efficient Textile Processing
            </h2>
          </RevealText>
          <RevealText delay={120}>
            <p className="text-sm text-slate-500 max-w-md leading-relaxed">
              Our textile processing infrastructure supports organized production, efficient material handling and reliable operational workflows. We focus on maintaining a structured working environment to manage processing requirements effectively.
            </p>
          </RevealText>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
          <RevealText delay={0} className="border-t border-slate-200 pt-6">
            <Factory className="w-7 h-7 mb-5 text-[#1C2B4B]" />
            <h4 className="text-sm font-bold uppercase tracking-wider mb-3">Processing Facilities</h4>
            <p className="text-sm text-slate-500 leading-relaxed">
              Facilities dedicated to handling textile washing, dyeing and other processing requirements.
            </p>
          </RevealText>
          <RevealText delay={90} className="border-t border-slate-200 pt-6">
            <Cog className="w-7 h-7 mb-5 text-[#1C2B4B]" />
            <h4 className="text-sm font-bold uppercase tracking-wider mb-3">Production Machinery</h4>
            <p className="text-sm text-slate-500 leading-relaxed">
              Industrial processing equipment designed to support efficient textile production operations.
            </p>
          </RevealText>
          <RevealText delay={180} className="border-t border-slate-200 pt-6">
            <Boxes className="w-7 h-7 mb-5 text-[#1C2B4B]" />
            <h4 className="text-sm font-bold uppercase tracking-wider mb-3">Material Management</h4>
            <p className="text-sm text-slate-500 leading-relaxed">
              Organized material handling and inventory management to support smooth production activities.
            </p>
          </RevealText>
          <RevealText delay={270} className="border-t border-slate-200 pt-6">
            <Workflow className="w-7 h-7 mb-5 text-[#1C2B4B]" />
            <h4 className="text-sm font-bold uppercase tracking-wider mb-3">Operational Management</h4>
            <p className="text-sm text-slate-500 leading-relaxed">
              Structured workflows that help coordinate orders, materials, processing activities and dispatch operations.
            </p>
          </RevealText>
        </div>
      </section>

      {/* Quality & Commitment */}
      <section id="quality" className="bg-slate-100/75 border-y border-slate-200 py-20 sm:py-24 px-8 sm:px-12 lg:px-6">
        <div className="max-w-[1400px] mx-auto">
          {/* Top Header Row */}
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-10 sm:mb-12">
            <RevealText>
              <h2 className="text-3xl sm:text-4xl lg:text-5xl font-medium tracking-tight text-slate-900 leading-[1.08] max-w-xl">
                Committed to Quality at Every Stage
              </h2>
            </RevealText>

            <RevealText delay={120}>
              <p className="text-xs sm:text-sm text-slate-500 max-w-md text-left leading-relaxed">
                At Perla Textiles Processor, quality is an essential part of our textile processing approach. We focus on understanding customer specifications, maintaining process consistency and paying attention to every stage of production.
              </p>
            </RevealText>
          </div>

          {/* Two-Column Interactive Showcase */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            {/* Left: Numbered Pillars Stack */}
            <div className="lg:col-span-6 flex flex-col gap-3.5 sm:gap-4">
              {qualityPillars.map((pillar, idx) => {
                const isActive = idx === activeQualityIdx;
                return (
                  <button
                    key={pillar.num}
                    type="button"
                    onClick={() => setActiveQualityIdx(idx)}
                    onMouseEnter={() => setActiveQualityIdx(idx)}
                    className={`w-full flex-1 min-h-[104px] sm:min-h-[120px] rounded-2xl bg-white px-5 sm:px-7 py-6 sm:py-7 flex items-center gap-6 sm:gap-8 text-left transition-all cursor-pointer border ${
                      isActive
                        ? 'border-[#1C2B4B]/25 shadow-md'
                        : 'border-slate-200/80 hover:border-slate-300 shadow-2xs'
                    }`}
                  >
                    <span
                      className={`text-4xl sm:text-5xl font-light tracking-tighter leading-none shrink-0 tabular-nums transition-colors ${
                        isActive ? 'text-[#1C2B4B]' : 'text-slate-300'
                      }`}
                    >
                      {pillar.num}
                    </span>
                    <div className="min-w-0 flex-1">
                      <h4
                        className={`text-sm sm:text-base font-semibold tracking-tight transition-colors ${
                          isActive ? 'text-[#1C2B4B]' : 'text-slate-700'
                        }`}
                      >
                        {pillar.title}
                      </h4>
                      <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                        {pillar.desc}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Right: Visual Feature Card with Inset Metric Badge */}
            <div className="lg:col-span-6">
              <div className="h-full bg-white rounded-3xl border border-slate-200/80 shadow-sm p-2.5 sm:p-3 flex flex-col justify-between">
                <div className="relative flex-1 min-h-[280px] sm:min-h-[340px] rounded-2xl overflow-hidden bg-[#1C2B4B]/10">
                  {qualityPillars.map((pillar, idx) => (
                    <img
                      key={pillar.num}
                      src={pillar.image}
                      alt={pillar.title}
                      loading="lazy"
                      decoding="async"
                      className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-300 ${
                        idx === activeQualityIdx ? 'opacity-100' : 'opacity-0 pointer-events-none'
                      }`}
                    />
                  ))}

                  {/* Deep navy gradient for crisp white text contrast across all photos */}
                  <div
                    className="absolute inset-0 pointer-events-none"
                    style={{
                      background:
                        'linear-gradient(180deg, rgba(28, 43, 75, 0.12) 0%, rgba(17, 24, 39, 0.80) 100%)'
                    }}
                  />

                  {/* Bottom-Left Overlay Heading */}
                  <div className="relative z-10 h-full flex items-end p-5 sm:p-7">
                    <h3
                      key={`title_${activeQuality.num}`}
                      className="text-xl sm:text-2xl lg:text-3xl font-medium text-white tracking-tight leading-snug max-w-[70%] pb-2 sm:pb-0 perla-caption-swap"
                    >
                      {activeQuality.overlayTitle}
                    </h3>
                  </div>

                  {/* Bottom-Right Inset White Floating Badge */}
                  <div className="absolute -right-[2px] -bottom-[2px] z-20 bg-white rounded-tl-2xl sm:rounded-tl-3xl px-5 sm:px-6 pt-4 pb-3.5 min-w-[155px] sm:min-w-[180px]">
                    <div
                      key={`metric_${activeQuality.num}`}
                      className="text-2xl sm:text-3xl font-semibold text-[#1C2B4B] tracking-tight leading-none perla-caption-swap"
                    >
                      {activeQuality.metric}
                    </div>
                    <div className="flex items-center justify-between gap-3 mt-2.5">
                      <span className="text-[11px] font-medium text-slate-500">
                        {activeQuality.metricLabel}
                      </span>
                      <span className="w-4 h-4 rounded-full bg-[#1C2B4B] text-white flex items-center justify-center shrink-0">
                        <Check className="w-2.5 h-2.5 stroke-[3]" />
                      </span>
                    </div>
                  </div>
                </div>

                {/* Lower Caption Strip */}
                <div className="px-3.5 sm:px-4 pt-3.5 pb-1.5 text-xs">
                  <span
                    key={`desc_${activeQuality.num}`}
                    className="inline-block text-slate-600 font-medium perla-caption-swap"
                  >
                    {activeQuality.desc}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <RevealText className="mt-14 pt-10 border-t border-slate-200 text-center">
            <p className="text-xl sm:text-2xl lg:text-3xl font-medium tracking-tight text-[#1C2B4B] max-w-4xl mx-auto">
              "Every fabric deserves attention. Every process deserves precision. Every customer deserves our commitment."
            </p>
          </RevealText>
        </div>
      </section>

      {/* 08. Contact Us */}
      <section id="contact" className="py-20 sm:py-24 px-8 sm:px-12 lg:px-6 max-w-[1400px] mx-auto">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
          <div className="lg:col-span-5 flex flex-col justify-between space-y-8">
            <RevealText>
              <h2 className="text-3xl sm:text-4xl lg:text-5xl font-medium tracking-tight leading-tight mb-6">
                Looking for a Reliable Textile Processing Partner?
              </h2>
              <p className="text-sm text-slate-500 leading-relaxed max-w-md">
                Connect with Perla Textiles Processor for professional textile washing, dyeing and processing solutions. Share your requirements with our team, and let&apos;s discuss how we can support your business.
              </p>
            </RevealText>

            <div className="border-t border-slate-200 pt-8 space-y-4">
              <div className="flex items-start gap-3 text-sm text-slate-600">
                <MapPin className="w-4 h-4 text-[#1C2B4B] shrink-0 mt-0.5" />
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#1C2B4B] mb-1">Location</div>
                  <div>Thirumudivakkam, Tamil Nadu, India</div>
                </div>
              </div>
              <p className="text-xs font-semibold text-slate-500 pt-2">
                Partner with Perla Textiles Processor for dependable textile processing solutions.
              </p>
            </div>
          </div>

          <div className="lg:col-span-7 bg-slate-50 border border-slate-200 rounded-2xl p-6 sm:p-10">
            <h3 className="text-xl font-semibold tracking-tight text-[#1C2B4B] mb-6">
              Let&apos;s Discuss Your Processing Requirements
            </h3>

            {enquirySubmitted && (
              <div className="mb-6 p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
                Thank you for your enquiry. Our team at Perla Textiles Processor will reach out to you shortly.
              </div>
            )}

            <form onSubmit={handleEnquirySubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                    Full Name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={enquiryForm.fullName}
                    onChange={(e) => setEnquiryForm({ ...enquiryForm, fullName: e.target.value })}
                    placeholder="Your full name"
                    className="w-full h-10 px-3.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:border-[#1C2B4B]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                    Company Name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={enquiryForm.companyName}
                    onChange={(e) => setEnquiryForm({ ...enquiryForm, companyName: e.target.value })}
                    placeholder="Your company name"
                    className="w-full h-10 px-3.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:border-[#1C2B4B]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                    Phone Number <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="tel"
                    required
                    value={enquiryForm.phone}
                    onChange={(e) => setEnquiryForm({ ...enquiryForm, phone: e.target.value })}
                    placeholder="+91 98400 00000"
                    className="w-full h-10 px-3.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:border-[#1C2B4B]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                    Email Address <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="email"
                    required
                    value={enquiryForm.email}
                    onChange={(e) => setEnquiryForm({ ...enquiryForm, email: e.target.value })}
                    placeholder="you@company.com"
                    className="w-full h-10 px-3.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:border-[#1C2B4B]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                    Service Required
                  </label>
                  <select
                    value={enquiryForm.service}
                    onChange={(e) => setEnquiryForm({ ...enquiryForm, service: e.target.value })}
                    className="w-full h-10 px-3 bg-white border border-slate-200 rounded-xl text-xs font-medium text-slate-900 focus:outline-none focus:border-[#1C2B4B] cursor-pointer"
                  >
                    <option value="Fabric Washing">Fabric Washing</option>
                    <option value="Fabric Dyeing">Fabric Dyeing</option>
                    <option value="Textile Processing">Textile Processing</option>
                    <option value="Fabric Finishing">Fabric Finishing</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                    Estimated Fabric Quantity
                  </label>
                  <input
                    type="text"
                    value={enquiryForm.quantity}
                    onChange={(e) => setEnquiryForm({ ...enquiryForm, quantity: e.target.value })}
                    placeholder="e.g. 5,000 pcs / 2,000 kg"
                    className="w-full h-10 px-3.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:border-[#1C2B4B]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                  Message
                </label>
                <textarea
                  rows={3}
                  value={enquiryForm.message}
                  onChange={(e) => setEnquiryForm({ ...enquiryForm, message: e.target.value })}
                  placeholder="Share fabric type, shade requirements, or delivery schedule..."
                  className="w-full p-3.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:border-[#1C2B4B]"
                />
              </div>

              <button
                type="submit"
                className="px-6 py-3 rounded-full bg-black hover:bg-neutral-800 text-white text-xs font-bold uppercase tracking-wider transition inline-flex items-center gap-2 cursor-pointer"
              >
                <span>Send Enquiry</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
};

