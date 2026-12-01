import React, { useState } from 'react';
import {
  ArrowRight,
  Droplets,
  Palette,
  Settings,
  Sparkles,
  CheckCircle2,
  Clock,
  Users,
  ShieldCheck,
  Factory,
  Cog,
  Boxes,
  Workflow,
  MapPin
} from 'lucide-react';
import { Button } from '../../components/ui/Button';
import navLogo from '../../assets/perla-nav-logo.png';
import footerLogo from '../../assets/perla-footer-logo.png';

interface LandingPageProps {
  onOpenLogin: () => void;
  onNavigateErp: () => void;
  isLoggedIn: boolean;
}

export const LandingPage: React.FC<LandingPageProps> = ({ onOpenLogin, onNavigateErp, isLoggedIn }) => {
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
    <div className="min-h-screen bg-white text-[#111827] font-sans selection:bg-[#1C2B4B] selection:text-white">
      {/* Top White Navbar */}
      <nav className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm">
        <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 max-w-[1400px] mx-auto w-full gap-4">
          <a href="#" className="flex items-center shrink-0">
            <img
              src={navLogo}
              alt="Perla Textiles Processor"
              className="h-9 sm:h-11 w-auto object-contain mix-blend-multiply select-none"
            />
          </a>

          <div className="flex items-center gap-6 shrink-0">
            <div className="hidden md:flex items-center gap-6 text-xs font-semibold text-slate-600">
              <a href="#" className="text-slate-900 hover:text-[#1C2B4B] transition">
                Home
              </a>
              <a href="#about" className="hover:text-[#1C2B4B] transition">
                About Us
              </a>
              <a href="#services" className="hover:text-[#1C2B4B] transition">
                Operations
              </a>
              <a href="#contact" className="hover:text-[#1C2B4B] transition">
                Contact
              </a>
            </div>

            <button
              type="button"
              onClick={onOpenLogin}
              className="px-5 py-2.5 rounded-full bg-[#111827] hover:bg-[#1C2B4B] text-white text-xs font-semibold tracking-wide transition shadow-xs cursor-pointer flex items-center gap-2"
            >
              <span>Login to ERP</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </nav>

      {/* Rounded Full-Width Video Hero Container */}
      <section className="px-4 sm:px-6 pb-16 max-w-[1400px] mx-auto">
        <div className="relative">
          <div className="relative w-full h-[calc(100vh-88px)] min-h-[540px] rounded-xl lg:rounded-3xl overflow-hidden bg-slate-950 flex items-end justify-start p-6 sm:p-10 lg:p-12 shadow-xl">
          <video
            src="/videos/Final_Perla_video.mp4"
            poster="/poster.jpg"
            preload="auto"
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
              Perla Textiles
              <span className="block text-2xl sm:text-4xl lg:text-5xl font-extrabold tracking-wide mt-1">
                Processor
              </span>
            </h1>

            <p className="text-xs sm:text-sm text-white/95 max-w-xl leading-relaxed font-semibold">
              Precision garment and fabric processing powered by modern soft-flow dyeing, eco-conscious chemical recipes, and reliable end-to-end production tracking.
            </p>

            <div className="pt-1.5 flex flex-wrap items-center justify-start gap-3">
              <button
                type="button"
                onClick={isLoggedIn ? onNavigateErp : onOpenLogin}
                className="px-6 py-2.5 rounded-full bg-white text-slate-950 hover:bg-slate-100 text-xs font-bold tracking-wide transition shadow-md cursor-pointer inline-flex items-center gap-2"
              >
                <span>{isLoggedIn ? 'Go to ERP Dashboard' : 'Login to ERP'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>

              <a
                href="#about"
                className="px-6 py-2.5 rounded-full border border-white/80 text-white hover:bg-white/15 backdrop-blur-xs text-xs font-semibold tracking-wide transition"
              >
                Explore Operations
              </a>
            </div>
          </div>
          </div>

          {/* Bottom-Right Floating Stats Card (Half inside video, half outside below) */}
          <div className="hidden lg:block lg:absolute lg:right-12 lg:-bottom-10 z-20 bg-white rounded-2xl shadow-xl border border-slate-200/90 px-8 py-5">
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

      {/* About Section */}
      <section id="about" className="py-20 sm:py-24 px-8 sm:px-12 lg:px-6 max-w-[1400px] mx-auto border-b border-slate-200">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
          <div className="lg:col-span-4">
            <h2 className="text-4xl sm:text-5xl font-medium tracking-tight mb-6">About Perla</h2>
            <div className="aspect-[4/3] bg-slate-100 mb-6 overflow-hidden">
              <img
                src="/factory-bg.jpg"
                alt="Team"
                className="w-full h-full object-cover grayscale opacity-90"
              />
            </div>
            <div className="grid grid-cols-3 gap-4 text-center border-t border-b border-slate-200 py-6">
              <div>
                <div className="text-xl font-bold">100%</div>
                <div className="text-[10px] text-slate-500 uppercase tracking-wider mt-1">Quality Fastness</div>
              </div>
              <div className="border-l border-slate-200">
                <div className="text-xl font-bold">5M+</div>
                <div className="text-[10px] text-slate-500 uppercase tracking-wider mt-1">Pcs Processed</div>
              </div>
              <div className="border-l border-slate-200">
                <div className="text-xl font-bold">98%+</div>
                <div className="text-[10px] text-slate-500 uppercase tracking-wider mt-1">On-time delivery</div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-8 flex flex-col justify-between">
            <div>
              <p className="text-xl sm:text-2xl text-slate-600 font-light leading-relaxed max-w-2xl">
                Discover how to unlock unparalleled operational efficiency. Achieve significant cost savings, and make smarter, data-driven business decisions that propel your textile organization forward.
              </p>
            </div>
            <div className="aspect-video bg-slate-100 mt-12 overflow-hidden">
              <img
                src="/factory-bg.jpg"
                alt="Operations"
                className="w-full h-full object-cover grayscale opacity-90"
              />
            </div>
          </div>
        </div>
      </section>

      {/* 03. Our Services */}
      <section id="services" className="py-20 sm:py-24 px-8 sm:px-12 lg:px-6 max-w-[1400px] mx-auto border-b border-slate-200">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-8 mb-16">
          <div>
            <h2 className="text-3xl sm:text-4xl lg:text-5xl font-medium tracking-tight max-w-2xl leading-tight">
              Comprehensive Textile Processing Services
            </h2>
          </div>
          <p className="text-sm text-slate-500 max-w-md leading-relaxed">
            Perla Textiles Processor provides reliable textile processing solutions designed to meet diverse fabric requirements. From fabric washing and dyeing to specialized processing, we focus on quality, consistency and efficient production.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
          <div className="border-t border-slate-200 pt-6">
            <Droplets className="w-7 h-7 mb-5 text-[#1C2B4B]" />
            <h4 className="text-sm font-bold uppercase tracking-wider mb-3">Fabric Washing</h4>
            <p className="text-sm text-slate-500 leading-relaxed">
              Professional fabric washing services designed to achieve the desired texture, appearance and finish while maintaining fabric quality.
            </p>
          </div>
          <div className="border-t border-slate-200 pt-6">
            <Palette className="w-7 h-7 mb-5 text-[#1C2B4B]" />
            <h4 className="text-sm font-bold uppercase tracking-wider mb-3">Fabric Dyeing</h4>
            <p className="text-sm text-slate-500 leading-relaxed">
              Reliable fabric dyeing solutions with attention to colour consistency, shade requirements and processing standards.
            </p>
          </div>
          <div className="border-t border-slate-200 pt-6">
            <Settings className="w-7 h-7 mb-5 text-[#1C2B4B]" />
            <h4 className="text-sm font-bold uppercase tracking-wider mb-3">Textile Processing</h4>
            <p className="text-sm text-slate-500 leading-relaxed">
              End-to-end textile processing solutions tailored to customer specifications, fabric types and production requirements.
            </p>
          </div>
          <div className="border-t border-slate-200 pt-6">
            <Sparkles className="w-7 h-7 mb-5 text-[#1C2B4B]" />
            <h4 className="text-sm font-bold uppercase tracking-wider mb-3">Fabric Finishing</h4>
            <p className="text-sm text-slate-500 leading-relaxed">
              Carefully managed finishing processes to enhance fabric appearance, feel and overall quality.
            </p>
          </div>
        </div>
      </section>

      {/* 04. Why Choose Perla */}
      <section id="why-perla" className="py-20 sm:py-24 px-8 sm:px-12 lg:px-6 max-w-[1400px] mx-auto">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-8 mb-16">
          <div>
            <h2 className="text-3xl sm:text-4xl lg:text-5xl font-medium tracking-tight max-w-2xl leading-tight">
              Why Businesses Choose Perla Textiles Processor
            </h2>
          </div>
          <p className="text-sm text-slate-500 max-w-md leading-relaxed">
            We combine industry experience, efficient processing methods and a customer-focused approach to deliver dependable textile processing solutions.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
          <div className="border-t border-slate-200 pt-6">
            <CheckCircle2 className="w-7 h-7 mb-5 text-[#1C2B4B]" />
            <h4 className="text-sm font-bold uppercase tracking-wider mb-3">Cost-Effective Processing</h4>
            <p className="text-sm text-slate-500 leading-relaxed">
              Efficient resource management and streamlined operations help reduce unnecessary processing costs.
            </p>
          </div>
          <div className="border-t border-slate-200 pt-6">
            <Clock className="w-7 h-7 mb-5 text-[#1C2B4B]" />
            <h4 className="text-sm font-bold uppercase tracking-wider mb-3">Timely Delivery</h4>
            <p className="text-sm text-slate-500 leading-relaxed">
              Organized workflows and production planning help us maintain efficient processing schedules and meet delivery commitments.
            </p>
          </div>
          <div className="border-t border-slate-200 pt-6">
            <Users className="w-7 h-7 mb-5 text-[#1C2B4B]" />
            <h4 className="text-sm font-bold uppercase tracking-wider mb-3">Customer-Focused Approach</h4>
            <p className="text-sm text-slate-500 leading-relaxed">
              We understand individual customer requirements and provide processing solutions tailored to their fabric and production needs.
            </p>
          </div>
          <div className="border-t border-slate-200 pt-6">
            <ShieldCheck className="w-7 h-7 mb-5 text-[#1C2B4B]" />
            <h4 className="text-sm font-bold uppercase tracking-wider mb-3">Consistent Quality</h4>
            <p className="text-sm text-slate-500 leading-relaxed">
              We emphasize process control and attention to detail to maintain consistent quality throughout every stage of textile processing.
            </p>
          </div>
        </div>
      </section>

      {/* 05. Our Workflow */}
      <section id="workflow" className="bg-[#1C2B4B] text-white py-20 sm:py-24 px-8 sm:px-12 lg:px-6">
        <div className="max-w-[1400px] mx-auto">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-16">
            <div>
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
            </div>

            <div className="space-y-0">
              <div className="flex gap-8 border-b border-blue-800/50 py-6">
                <div className="text-sm font-mono font-bold text-blue-300/70 shrink-0">01</div>
                <div>
                  <h4 className="text-sm font-bold uppercase tracking-wider mb-1.5">Order Confirmation</h4>
                  <p className="text-sm text-blue-100/75 leading-relaxed">
                    We understand customer requirements, confirm fabric specifications and finalize processing details before production begins.
                  </p>
                </div>
              </div>
              <div className="flex gap-8 border-b border-blue-800/50 py-6">
                <div className="text-sm font-mono font-bold text-blue-300/70 shrink-0">02</div>
                <div>
                  <h4 className="text-sm font-bold uppercase tracking-wider mb-1.5">Material Inward</h4>
                  <p className="text-sm text-blue-100/75 leading-relaxed">
                    Incoming fabrics are received, recorded and checked against the confirmed purchase or processing order.
                  </p>
                </div>
              </div>
              <div className="flex gap-8 border-b border-blue-800/50 py-6">
                <div className="text-sm font-mono font-bold text-blue-300/70 shrink-0">03</div>
                <div>
                  <h4 className="text-sm font-bold uppercase tracking-wider mb-1.5">Textile Processing</h4>
                  <p className="text-sm text-blue-100/75 leading-relaxed">
                    The required washing, dyeing and other processing operations are carried out according to the agreed specifications.
                  </p>
                </div>
              </div>
              <div className="flex gap-8 border-b border-blue-800/50 py-6">
                <div className="text-sm font-mono font-bold text-blue-300/70 shrink-0">04</div>
                <div>
                  <h4 className="text-sm font-bold uppercase tracking-wider mb-1.5">Quality Inspection</h4>
                  <p className="text-sm text-blue-100/75 leading-relaxed">
                    Processed fabrics undergo quality checks to ensure they meet the required specifications and customer expectations.
                  </p>
                </div>
              </div>
              <div className="flex gap-8 py-6">
                <div className="text-sm font-mono font-bold text-blue-300/70 shrink-0">05</div>
                <div>
                  <h4 className="text-sm font-bold uppercase tracking-wider mb-1.5">Outward &amp; Delivery</h4>
                  <p className="text-sm text-blue-100/75 leading-relaxed">
                    Completed materials are recorded, prepared for dispatch and handed over for delivery within the planned schedule.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 06. Infrastructure */}
      <section id="infrastructure" className="py-20 sm:py-24 px-8 sm:px-12 lg:px-6 max-w-[1400px] mx-auto border-b border-slate-200">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-8 mb-16">
          <div>
            <h2 className="text-3xl sm:text-4xl lg:text-5xl font-medium tracking-tight max-w-2xl leading-tight">
              Infrastructure Built for Efficient Textile Processing
            </h2>
          </div>
          <p className="text-sm text-slate-500 max-w-md leading-relaxed">
            Our textile processing infrastructure supports organized production, efficient material handling and reliable operational workflows. We focus on maintaining a structured working environment to manage processing requirements effectively.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
          <div className="border-t border-slate-200 pt-6">
            <Factory className="w-7 h-7 mb-5 text-[#1C2B4B]" />
            <h4 className="text-sm font-bold uppercase tracking-wider mb-3">Processing Facilities</h4>
            <p className="text-sm text-slate-500 leading-relaxed">
              Facilities dedicated to handling textile washing, dyeing and other processing requirements.
            </p>
          </div>
          <div className="border-t border-slate-200 pt-6">
            <Cog className="w-7 h-7 mb-5 text-[#1C2B4B]" />
            <h4 className="text-sm font-bold uppercase tracking-wider mb-3">Production Machinery</h4>
            <p className="text-sm text-slate-500 leading-relaxed">
              Industrial processing equipment designed to support efficient textile production operations.
            </p>
          </div>
          <div className="border-t border-slate-200 pt-6">
            <Boxes className="w-7 h-7 mb-5 text-[#1C2B4B]" />
            <h4 className="text-sm font-bold uppercase tracking-wider mb-3">Material Management</h4>
            <p className="text-sm text-slate-500 leading-relaxed">
              Organized material handling and inventory management to support smooth production activities.
            </p>
          </div>
          <div className="border-t border-slate-200 pt-6">
            <Workflow className="w-7 h-7 mb-5 text-[#1C2B4B]" />
            <h4 className="text-sm font-bold uppercase tracking-wider mb-3">Operational Management</h4>
            <p className="text-sm text-slate-500 leading-relaxed">
              Structured workflows that help coordinate orders, materials, processing activities and dispatch operations.
            </p>
          </div>
        </div>
      </section>

      {/* 07. Quality & Commitment */}
      <section id="quality" className="py-20 sm:py-24 px-8 sm:px-12 lg:px-6 max-w-[1400px] mx-auto border-b border-slate-200">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
          <div className="lg:col-span-5">
            <h2 className="text-3xl sm:text-4xl lg:text-5xl font-medium tracking-tight leading-tight mb-6">
              Committed to Quality at Every Stage
            </h2>
            <p className="text-sm text-slate-500 leading-relaxed">
              At Perla Textiles Processor, quality is an essential part of our textile processing approach. We focus on understanding customer specifications, maintaining process consistency and paying attention to every stage of production.
            </p>
          </div>

          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-8">
            <div className="border-t border-slate-200 pt-6">
              <h4 className="text-sm font-bold uppercase tracking-wider text-[#1C2B4B] mb-2">Process Consistency</h4>
              <p className="text-sm text-slate-500 leading-relaxed">
                Following organized processing methods to maintain consistent results.
              </p>
            </div>
            <div className="border-t border-slate-200 pt-6">
              <h4 className="text-sm font-bold uppercase tracking-wider text-[#1C2B4B] mb-2">Attention to Detail</h4>
              <p className="text-sm text-slate-500 leading-relaxed">
                Carefully handling fabric requirements throughout processing.
              </p>
            </div>
            <div className="border-t border-slate-200 pt-6">
              <h4 className="text-sm font-bold uppercase tracking-wider text-[#1C2B4B] mb-2">Customer Satisfaction</h4>
              <p className="text-sm text-slate-500 leading-relaxed">
                Prioritizing customer specifications and expectations.
              </p>
            </div>
            <div className="border-t border-slate-200 pt-6">
              <h4 className="text-sm font-bold uppercase tracking-wider text-[#1C2B4B] mb-2">Continuous Improvement</h4>
              <p className="text-sm text-slate-500 leading-relaxed">
                Working towards better operational efficiency and processing quality.
              </p>
            </div>
          </div>
        </div>

        <div className="mt-16 pt-12 border-t border-slate-200 text-center">
          <p className="text-xl sm:text-2xl lg:text-3xl font-medium tracking-tight text-[#1C2B4B] max-w-4xl mx-auto">
            "Every fabric deserves attention. Every process deserves precision. Every customer deserves our commitment."
          </p>
        </div>
      </section>

      {/* 08. Contact Us */}
      <section id="contact" className="py-20 sm:py-24 px-8 sm:px-12 lg:px-6 max-w-[1400px] mx-auto">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
          <div className="lg:col-span-5 flex flex-col justify-between space-y-8">
            <div>
              <h2 className="text-3xl sm:text-4xl lg:text-5xl font-medium tracking-tight leading-tight mb-6">
                Looking for a Reliable Textile Processing Partner?
              </h2>
              <p className="text-sm text-slate-500 leading-relaxed max-w-md">
                Connect with Perla Textiles Processor for professional textile washing, dyeing and processing solutions. Share your requirements with our team, and let&apos;s discuss how we can support your business.
              </p>
            </div>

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
                className="px-6 py-3 rounded-full bg-[#1C2B4B] hover:bg-slate-900 text-white text-xs font-bold uppercase tracking-wider transition inline-flex items-center gap-2 cursor-pointer"
              >
                <span>Send Enquiry</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-black text-white">
        <div className="py-14 px-8 sm:px-12 lg:px-6 max-w-[1400px] mx-auto">
          <div className="flex flex-col md:flex-row justify-between items-center gap-8 mb-14">
            <div className="flex items-center justify-center md:justify-start w-full md:w-auto">
              <img
                src={footerLogo}
                alt="Perla Textiles Processor"
                className="h-28 sm:h-36 md:h-44 w-auto object-contain mix-blend-screen select-none"
              />
            </div>

            <div className="flex justify-center md:justify-start gap-12 sm:gap-16 text-xs text-slate-300 w-full md:w-auto">
              <div className="space-y-2 text-left">
                <div className="font-bold uppercase tracking-wider text-white mb-4">India</div>
                <p>Thirumudivakkam, Chennai</p>
                <p>Tamil Nadu, 600132</p>
              </div>
              <div className="space-y-2 text-left">
                <div className="font-bold uppercase tracking-wider text-white mb-4">Contact</div>
                <p>info@perlatextiles.com</p>
                <p>+91 98400 12345</p>
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row justify-between items-center text-xs text-slate-400 border-t border-white/15 pt-8">
            <div className="flex flex-wrap justify-center sm:justify-start gap-6 mb-4 sm:mb-0">
              <a href="#about" className="hover:text-white transition">About</a>
              <a href="#features" className="hover:text-white transition">Features</a>
              <a href="#impact" className="hover:text-white transition">Impact</a>
            </div>
            <div className="flex flex-wrap justify-center sm:justify-end gap-6">
              <a href="#" className="hover:text-white transition">SEE MAPS ↗</a>
              <a href="#" className="hover:text-white transition">VIEW DIRECTIONS ↗</a>
              <a href="#" className="hover:text-white transition">EXPLORE MORE ↗</a>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
};

