import { motion, useReducedMotion } from 'framer-motion';

interface AnimatedBackgroundProps {
  variant?: 'hero' | 'ambient';
}

/**
 * GPU-composited animated monochrome background with drifting radial light fields,
 * sweeping grid lattice, and subtle orbital radar rings.
 */
export function AnimatedBackground({ variant = 'ambient' }: AnimatedBackgroundProps) {
  const prefersReducedMotion = useReducedMotion();
  const isHero = variant === 'hero';

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-black"
    >
      {/* Subtle Perspective Dot / Grid Field */}
      <div
        className="absolute inset-0"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(255,255,255,0.045) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.045) 1px, transparent 1px)',
          backgroundSize: isHero ? '48px 48px' : '64px 64px',
          maskImage:
            'radial-gradient(ellipse 80% 70% at 50% 45%, rgba(0,0,0,1) 25%, rgba(0,0,0,0) 100%)',
          WebkitMaskImage:
            'radial-gradient(ellipse 80% 70% at 50% 45%, rgba(0,0,0,1) 25%, rgba(0,0,0,0) 100%)',
        }}
      />

      {/* Drifting Monochrome Radial Glow Orb 1 */}
      <motion.div
        animate={
          prefersReducedMotion
            ? undefined
            : {
                x: ['-8%', '10%', '-4%'],
                y: ['-6%', '8%', '-6%'],
                scale: [1, 1.12, 1],
                opacity: isHero ? [0.16, 0.24, 0.16] : [0.08, 0.14, 0.08],
              }
        }
        transition={{ duration: 16, repeat: Infinity, ease: 'easeInOut' }}
        className="absolute -top-32 -left-32 h-[540px] w-[540px] rounded-full"
        style={{
          background:
            'radial-gradient(circle, rgba(255,255,255,0.22) 0%, rgba(163,163,163,0.06) 45%, transparent 72%)',
        }}
      />

      {/* Drifting Monochrome Radial Glow Orb 2 */}
      <motion.div
        animate={
          prefersReducedMotion
            ? undefined
            : {
                x: ['6%', '-10%', '6%'],
                y: ['8%', '-8%', '8%'],
                scale: [1.08, 0.96, 1.08],
                opacity: isHero ? [0.12, 0.2, 0.12] : [0.06, 0.11, 0.06],
              }
        }
        transition={{ duration: 20, repeat: Infinity, ease: 'easeInOut' }}
        className="absolute -right-28 -bottom-36 h-[600px] w-[600px] rounded-full"
        style={{
          background:
            'radial-gradient(circle, rgba(255,255,255,0.18) 0%, rgba(115,115,115,0.05) 48%, transparent 74%)',
        }}
      />

      {/* Sweeping Radar / Scan Beam */}
      {!prefersReducedMotion && (
        <motion.div
          animate={{ y: ['-15vh', '115vh'] }}
          transition={{ duration: isHero ? 9 : 13, repeat: Infinity, ease: 'linear' }}
          className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent"
        />
      )}

      {/* Subtle Orbital Ring Accent on Hero */}
      {isHero && (
        <motion.div
          animate={prefersReducedMotion ? undefined : { rotate: 360 }}
          transition={{ duration: 48, repeat: Infinity, ease: 'linear' }}
          className="absolute top-1/2 left-1/4 hidden h-[520px] w-[520px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-dashed border-white/[0.08] lg:block"
        >
          <span className="absolute -top-1 left-1/2 h-2 w-2 -translate-x-1/2 rounded-full bg-white/50" />
        </motion.div>
      )}
    </div>
  );
}
