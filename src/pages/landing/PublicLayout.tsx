import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import navLogo from '../../assets/perla-nav-logo.png';
import footerLogo from '../../assets/perla-footer-logo.png';
import footerFabricTexture from '../../assets/footer-fabric-texture.jpg';
import footerFringeBorder from '../../assets/footer-fringe-border.png';

export interface PublicPageProps {
  onOpenLogin: () => void;
  onNavigateErp: () => void;
  isLoggedIn: boolean;
}

interface PublicLayoutProps extends PublicPageProps {
  activePage: 'home' | 'about';
  children: React.ReactNode;
}

export const PublicLayout: React.FC<PublicLayoutProps> = ({
  activePage,
  onOpenLogin,
  onNavigateErp,
  isLoggedIn,
  children
}) => {
  const { pathname } = useLocation();

  const handleHomeClick = () => {
    if (pathname === '/') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleAboutClick = () => {
    if (pathname === '/about') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleSectionClick = (sectionId: string) => {
    if (pathname === '/') {
      const target = document.getElementById(sectionId);
      if (target) {
        target.scrollIntoView({ behavior: 'smooth' });
      }
    }
  };

  return (
    <div className="min-h-screen bg-white text-[#111827] font-sans selection:bg-[#1C2B4B] selection:text-white flex flex-col">
      {/* Top White Navbar */}
      <nav className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm">
        <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 max-w-[1400px] mx-auto w-full gap-4">
          <Link to="/" onClick={handleHomeClick} className="flex items-center shrink-0">
            <img
              src={navLogo}
              alt="Perla Textiles Processor"
              className="h-9 sm:h-11 w-auto object-contain mix-blend-multiply select-none"
            />
          </Link>

          <div className="flex items-center gap-6 shrink-0">
            <div className="hidden md:flex items-center gap-6 text-xs font-semibold text-slate-600">
              <Link
                to="/"
                onClick={handleHomeClick}
                className={`hover:text-[#1C2B4B] transition ${activePage === 'home' ? 'text-slate-900' : ''}`}
              >
                Home
              </Link>
              <Link
                to="/about"
                onClick={handleAboutClick}
                className={`hover:text-[#1C2B4B] transition ${activePage === 'about' ? 'text-slate-900' : ''}`}
              >
                About Us
              </Link>
              <Link
                to="/#services"
                onClick={() => handleSectionClick('services')}
                className="hover:text-[#1C2B4B] transition"
              >
                Operations
              </Link>
              <Link
                to="/#contact"
                onClick={() => handleSectionClick('contact')}
                className="hover:text-[#1C2B4B] transition"
              >
                Contact
              </Link>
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

      <main className="flex-1">{children}</main>

      {/* Stitched Denim Short-Frayed Edge at Start of Footer */}
      <div
        aria-hidden="true"
        className="w-full h-9 sm:h-11 md:h-12 bg-white select-none pointer-events-none -mb-px"
        style={{
          backgroundImage: `url(${footerFringeBorder})`,
          backgroundRepeat: 'repeat-x',
          backgroundSize: 'auto 100%',
          backgroundPosition: 'left bottom'
        }}
      />

      {/* Footer with Tactile Fabric Texture & Clean Grid Alignment */}
      <footer className="relative overflow-hidden bg-[#0A0F18] text-white">
        {/* Woven Fabric Texture Backdrop */}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-cover bg-center opacity-55 pointer-events-none"
          style={{ backgroundImage: `url(${footerFabricTexture})` }}
        />
        {/* Depth Vignette for Crisp Typography Contrast */}
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              'linear-gradient(180deg, rgba(10, 15, 24, 0.72) 0%, rgba(10, 15, 24, 0.50) 45%, rgba(7, 11, 18, 0.88) 100%)'
          }}
        />

        <div className="relative z-10 py-14 sm:py-16 lg:py-20 px-6 sm:px-12 lg:px-6 max-w-[1400px] mx-auto">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
            {/* Brand Column: Centered on mobile & tablet, left-aligned on desktop */}
            <div className="lg:col-span-5 flex flex-col items-center text-center lg:items-start lg:text-left">
              <img
                src={footerLogo}
                alt="Perla Textiles Processor"
                className="h-28 sm:h-32 lg:h-28 w-auto object-contain mix-blend-screen select-none lg:-ml-2"
              />
              <p className="text-xs sm:text-sm text-slate-300/90 leading-relaxed max-w-sm mt-3 lg:mt-4">
                Precision garment and fabric processing powered by modern soft-flow dyeing, eco-conscious chemical recipes, and reliable end-to-end production tracking.
              </p>
            </div>

            {/* Aligned Columns: Centered 2-col (India & Contact) on mobile & tablet, 3-col on lg+ */}
            <div className="lg:col-span-7 grid grid-cols-2 lg:grid-cols-3 gap-6 sm:gap-10 max-w-lg mx-auto w-full lg:max-w-none lg:pt-3 text-xs">
              <div className="hidden lg:block space-y-3 text-left">
                <div className="text-[11px] font-bold uppercase tracking-wider text-white/95">
                  Navigation
                </div>
                <ul className="space-y-2.5 text-slate-300">
                  <li>
                    <Link to="/" onClick={handleHomeClick} className="hover:text-white transition">
                      Home
                    </Link>
                  </li>
                  <li>
                    <Link to="/about" onClick={handleAboutClick} className="hover:text-white transition">
                      About Us
                    </Link>
                  </li>
                  <li>
                    <Link
                      to="/#services"
                      onClick={() => handleSectionClick('services')}
                      className="hover:text-white transition"
                    >
                      Operations
                    </Link>
                  </li>
                  <li>
                    <Link
                      to="/#contact"
                      onClick={() => handleSectionClick('contact')}
                      className="hover:text-white transition"
                    >
                      Contact
                    </Link>
                  </li>
                </ul>
              </div>

              <div className="space-y-2.5 lg:space-y-3 text-center lg:text-left">
                <div className="text-[11px] font-bold uppercase tracking-wider text-white/95">
                  India
                </div>
                <div className="space-y-1.5 lg:space-y-2 text-slate-300 leading-relaxed">
                  <p className="text-white font-medium hidden lg:block">Perla Textiles Processor</p>
                  <p>Thirumudivakkam, Chennai</p>
                  <p>Tamil Nadu, 600132</p>
                </div>
              </div>

              <div className="space-y-2.5 lg:space-y-3 text-center lg:text-left">
                <div className="text-[11px] font-bold uppercase tracking-wider text-white/95">
                  Contact
                </div>
                <div className="space-y-1.5 lg:space-y-2.5 text-slate-300">
                  <p className="break-all sm:break-normal">
                    <a href="mailto:info@perlatextiles.com" className="hover:text-white transition">
                      info@perlatextiles.com
                    </a>
                  </p>
                  <p>
                    <a href="tel:+919840012345" className="hover:text-white transition">
                      +91 98400 12345
                    </a>
                  </p>
                  <p className="pt-1 hidden lg:block">
                    <Link
                      to="/#contact"
                      onClick={() => handleSectionClick('contact')}
                      className="inline-flex items-center gap-1.5 font-semibold text-white hover:text-blue-200 transition"
                    >
                      <span>Start Enquiry</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-10 lg:mt-14 pt-8 border-t border-white/15 flex flex-col gap-5 lg:gap-4 text-xs text-slate-400">
            {/* Mobile & Tablet Centered Nav Links Row (4 links) */}
            <div className="flex lg:hidden flex-wrap justify-center gap-x-6 gap-y-2.5 text-slate-300">
              <Link to="/" onClick={handleHomeClick} className="hover:text-white transition">
                Home
              </Link>
              <Link to="/about" onClick={handleAboutClick} className="hover:text-white transition">
                About Us
              </Link>
              <Link
                to="/#services"
                onClick={() => handleSectionClick('services')}
                className="hover:text-white transition"
              >
                Operations
              </Link>
              <Link
                to="/#contact"
                onClick={() => handleSectionClick('contact')}
                className="hover:text-white transition"
              >
                Contact
              </Link>
            </div>

            <div className="flex flex-col-reverse lg:flex-row justify-between items-center gap-4 text-center lg:text-left">
              <p>© {new Date().getFullYear()} Perla Textiles Processor. All rights reserved.</p>
              <div className="flex flex-wrap justify-center lg:justify-end items-center gap-5 sm:gap-6">
                <button
                  type="button"
                  onClick={isLoggedIn ? onNavigateErp : onOpenLogin}
                  className="hover:text-white transition cursor-pointer"
                >
                  LOGIN TO ERP ↗
                </button>
                <Link
                  to="/#infrastructure"
                  onClick={() => handleSectionClick('infrastructure')}
                  className="hover:text-white transition"
                >
                  INFRASTRUCTURE ↗
                </Link>
                <Link
                  to="/#contact"
                  onClick={() => handleSectionClick('contact')}
                  className="hover:text-white transition"
                >
                  ENQUIRE NOW ↗
                </Link>
              </div>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
};
