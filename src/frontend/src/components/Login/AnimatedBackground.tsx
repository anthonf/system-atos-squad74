// Fundo animado da tela de login (layout "Fundo Animado Profissional"): grade em perspectiva, brilhos, órbitas, feixes e ruído.
// Todas as cores vêm dos tokens do tema, então funciona nos temas claro e escuro. É decorativo (aria-hidden) e respeita
// "reduzir movimento" do sistema (as animações são desligadas).
import React from 'react';
import { Box } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import { keyframes } from '@emotion/react';

const gridDrift = keyframes`to { background-position: 68px 68px; }`;
const glowFloat = keyframes`to { transform: translate(9%, 7%) scale(1.15); }`;
const orbitPulse = keyframes`50% { opacity: .45; transform: translate(-50%, -50%) rotate(-7deg) scale(1.035); }`;
const beamScan = keyframes`50% { opacity: .08; transform: translate(22vw, 12vh) rotate(-35deg); }`;

const NOISE = "url(\"data:image/svg+xml,%3Csvg viewBox='0 0 180 180' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")";

/** Desliga a animação para quem pediu menos movimento. */
const still = { '@media (prefers-reduced-motion: reduce)': { animation: 'none' } } as const;

export default function AnimatedBackground() {
  const { atos } = useTheme();
  const brand = atos.brandText;
  const bg = atos.surfaceCanvas;
  const line = alpha(atos.textPrimary, 0.06);

  const orbit = {
    position: 'absolute', left: '50%', top: '50%', aspectRatio: '1.9', borderRadius: '50%', border: '1px solid',
    '& > span': { position: 'absolute', top: '38%', right: '1%', width: 6, height: 6, borderRadius: 999, bgcolor: brand, boxShadow: `0 0 18px 5px ${alpha(brand, 0.5)}` },
  } as const;
  const beam = { position: 'absolute', width: '45vw', height: '1px', opacity: 0.25, background: `linear-gradient(90deg, transparent, ${brand}, transparent)`, ...still } as const;
  const glow = { position: 'absolute', width: '44vw', aspectRatio: '1', borderRadius: '50%', filter: 'blur(105px)', bgcolor: atos.brandPrimary, ...still } as const;

  return (
    <Box aria-hidden sx={{ position: 'fixed', inset: 0, overflow: 'hidden', pointerEvents: 'none', zIndex: 0 }}>
      {/* grade em perspectiva */}
      <Box sx={{
        position: 'absolute', inset: '-20%', opacity: 0.22,
        backgroundImage: `linear-gradient(${line} 1px, transparent 1px), linear-gradient(90deg, ${line} 1px, transparent 1px)`,
        backgroundSize: '68px 68px',
        maskImage: 'radial-gradient(ellipse 56% 58% at 50% 47%, black, transparent)',
        WebkitMaskImage: 'radial-gradient(ellipse 56% 58% at 50% 47%, black, transparent)',
        transform: 'perspective(600px) rotateX(58deg) translateY(27%)',
        animation: `${gridDrift} 18s linear infinite`, ...still,
      }} />
      {/* brilhos */}
      <Box sx={{ ...glow, top: '-29%', right: '-15%', opacity: 0.15, animation: `${glowFloat} 13s ease-in-out infinite alternate` }} />
      <Box sx={{ ...glow, bottom: '-38%', left: '-16%', opacity: 0.1, animation: `${glowFloat} 13s ease-in-out -6s infinite alternate` }} />
      {/* órbitas */}
      <Box sx={{ ...orbit, width: { xs: '150vw', sm: 'min(78vw, 1250px)' }, borderColor: alpha(brand, 0.15), transform: 'translate(-50%, -50%) rotate(-11deg)', animation: `${orbitPulse} 8s ease-in-out infinite`, ...still }}><span /></Box>
      <Box sx={{ ...orbit, width: { xs: '120vw', sm: 'min(63vw, 980px)' }, borderColor: alpha(atos.textPrimary, 0.08), transform: 'translate(-50%, -50%) rotate(17deg)', animation: `${orbitPulse} 8s ease-in-out -4s infinite`, ...still }}><span /></Box>
      {/* feixes de luz */}
      <Box sx={{ ...beam, top: '20%', left: '-9%', transform: 'rotate(-35deg)', animation: `${beamScan} 10s ease-in-out infinite` }} />
      <Box sx={{ ...beam, right: '-13%', bottom: '16%', transform: 'rotate(-35deg)', animation: `${beamScan} 10s ease-in-out -5s infinite` }} />
      {/* ruído e vinheta */}
      <Box sx={{ position: 'absolute', inset: 0, opacity: 0.022, backgroundImage: NOISE }} />
      <Box sx={{ position: 'absolute', inset: 0, background: `radial-gradient(circle at 50% 46%, transparent 0, ${alpha(bg, 0.12)} 35%, ${alpha(bg, 0.76)} 83%)` }} />
    </Box>
  );
}
