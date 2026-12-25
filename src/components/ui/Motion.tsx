import React, { useEffect, useState } from 'react';
import { motion, useSpring, useTransform, animate, type HTMLMotionProps } from 'motion/react';

export const ORBI_EASE = [0.16, 1, 0.3, 1] as const;

export const ORBI_SPRING = {
  type: 'spring' as const,
  stiffness: 420,
  damping: 34,
  mass: 0.85,
};

export const ORBI_LOGO_URL = 'https://media-stock.orbifinancial.com/ORBI_LOGO_Blue.png';

export function OrbiLogoMark({
  className = 'h-7',
  variant = 'auto',
}: {
  className?: string;
  variant?: 'auto' | 'white' | 'blue';
}) {
  const filterClass =
    variant === 'white'
      ? 'brightness-0 invert'
      : variant === 'blue'
      ? ''
      : 'dark:brightness-0 dark:invert';

  return (
    <span
      className={`relative inline-block overflow-hidden aspect-[663/283] shrink-0 select-none ${className}`}
      aria-label="ORBI"
    >
      <img
        src={ORBI_LOGO_URL}
        alt="ORBI"
        draggable={false}
        className={`absolute max-w-none pointer-events-none transition-[filter] duration-200 ${filterClass}`}
        style={{
          width: '125.94%',
          height: '287.28%',
          left: '-13.27%',
          top: '-98.94%',
        }}
      />
    </span>
  );
}

export function PageReveal({
  children,
  className,
  delay = 0,
}: {
  children: React.ReactNode;
  className?: string;
  delay?: number;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -6 }}
      transition={{ duration: 0.28, delay, ease: ORBI_EASE }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function StaggerGroup({
  children,
  className,
  stagger = 0.045,
}: {
  children: React.ReactNode;
  className?: string;
  stagger?: number;
}) {
  return (
    <motion.div
      initial="hidden"
      animate="visible"
      variants={{
        hidden: {},
        visible: {
          transition: {
            staggerChildren: stagger,
          },
        },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function StaggerItem({
  children,
  className,
  ...rest
}: HTMLMotionProps<'div'> & { children: React.ReactNode }) {
  return (
    <motion.div
      variants={{
        hidden: { opacity: 0, y: 10 },
        visible: {
          opacity: 1,
          y: 0,
          transition: { duration: 0.34, ease: ORBI_EASE },
        },
      }}
      className={className}
      {...rest}
    >
      {children}
    </motion.div>
  );
}

export function AnimatedNumber({
  value,
  format,
  className,
}: {
  value: number;
  format: (v: number) => string;
  className?: string;
}) {
  const spring = useSpring(value, { stiffness: 120, damping: 24, mass: 0.6 });
  const rounded = useTransform(spring, (latest) => format(latest));
  const [display, setDisplay] = useState(() => format(value));

  useEffect(() => {
    const controls = animate(spring, value, { duration: 0.55, ease: ORBI_EASE });
    return () => controls.stop();
  }, [value, spring]);

  useEffect(() => {
    return rounded.on('change', (latest) => setDisplay(latest));
  }, [rounded]);

  return <span className={className}>{display}</span>;
}
