// Tela de login única (layout "Fundo Animado Profissional"): fundo animado, topo com logo da Atos Capital, idioma e tema,
// cartão em vidro. Dois tipos de conta (administrador e membro da equipe). Só renderização; estado em useApp.ts.
import React from 'react';
import {
  Box, Button, Checkbox, CircularProgress, FormControlLabel, IconButton, InputAdornment, Link, Paper, Stack, Typography,
} from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { ArrowForward, DarkModeOutlined, LightModeOutlined, VerifiedUserOutlined, Visibility, VisibilityOff } from '@mui/icons-material';
import type { Session, ThemeMode } from '../../types';
import FormTextField from '../form/FormTextField';
import LanguageSwitcher from '../LanguageSwitcher';
import { BrandMark, Eyebrow } from '../ui';
import AnimatedBackground from './AnimatedBackground';
import { PASSWORD_MIN, useLogin } from './useApp';
import type { LoginForm } from './useApp';

interface LoginScreenProps {
  onLogin: (session: Session) => void;
  themeMode: ThemeMode;
  setThemeMode: (mode: ThemeMode) => void;
}

export default function LoginScreen({ onLogin, themeMode, setThemeMode }: LoginScreenProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { atos } = theme;
  const { control, submit, loading, showSenha, toggleSenha } = useLogin(onLogin);
  const glass = (a: number) => alpha(atos.surfaceBase, a);

  const fieldSx = {
    '& .MuiOutlinedInput-root': { borderRadius: '14px', bgcolor: alpha(atos.textPrimary, 0.035) },
    '& .MuiOutlinedInput-input': { py: '16px', px: '18px', fontSize: 15 },
  };

  return (
    <Box sx={{
      position: 'relative', minHeight: '100vh', '@supports (min-height: 100dvh)': { minHeight: '100dvh' },
      display: 'flex', flexDirection: 'column', bgcolor: 'background.default', overflow: 'hidden',
    }}>
      <AnimatedBackground />

      {/* Topo: logo da Atos Capital à esquerda; idioma e tema à direita (em fluxo, nunca se sobrepõem). */}
      <Stack component="header" direction="row" alignItems="center" justifyContent="space-between" flexWrap="wrap" useFlexGap spacing={1}
        sx={{ position: 'relative', zIndex: 2, px: { xs: 2, sm: 4.25 }, py: { xs: 2, sm: 3.25 } }}>
        <BrandMark onDark={themeMode === 'dark'} width="clamp(130px, 18vw, 210px)" />
        <Stack direction="row" alignItems="center" spacing={1.25}>
          <Box sx={{ bgcolor: glass(0.7), backdropFilter: 'blur(8px)', borderRadius: 1 }}><LanguageSwitcher /></Box>
          <Button variant="outlined" onClick={() => setThemeMode(themeMode === 'light' ? 'dark' : 'light')}
            startIcon={themeMode === 'light' ? <DarkModeOutlined /> : <LightModeOutlined />} aria-label={t('login.themeToggleAria')}
            sx={{ borderRadius: 999, height: 40, px: 2.25, fontSize: 13, bgcolor: glass(0.6), backdropFilter: 'blur(8px)' }}>
            {themeMode === 'light' ? t('login.themeDark') : t('login.themeLight')}
          </Button>
        </Stack>
      </Stack>

      <Box component="main" sx={{ position: 'relative', zIndex: 1, flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', px: { xs: 2, sm: 3 }, pt: 0.5, pb: 3 }}>
        <Paper elevation={0} sx={{
          position: 'relative', overflow: 'hidden', width: 'min(100%, 640px)', p: { xs: '28px 22px', sm: '38px 44px', md: '42px 48px' },
          borderRadius: { xs: '24px', sm: '32px' }, border: 1, borderColor: 'divider', bgcolor: glass(0.86), backdropFilter: 'blur(28px)',
          boxShadow: theme.palette.mode === 'dark' ? '0 32px 90px rgba(0,0,0,0.45)' : '0 32px 90px rgba(24,24,30,0.12)',
        }}>
          <Box aria-hidden sx={{ position: 'absolute', top: 0, left: '18%', width: '64%', height: '1px', background: `linear-gradient(90deg, transparent, ${alpha(atos.brandText, 0.7)}, transparent)` }} />

          <Stack direction="row" alignItems={{ xs: 'flex-start', sm: 'center' }} spacing={{ xs: 2, sm: 3 }} sx={{ mb: { xs: 3, sm: 4 } }}>
            <Box aria-hidden sx={{
              width: { xs: 46, sm: 60 }, height: { xs: 46, sm: 60 }, flexShrink: 0, borderRadius: '50%', display: 'grid', placeItems: 'center',
              bgcolor: atos.brandPrimary, color: atos.onBrand, boxShadow: `0 0 0 7px ${alpha(atos.brandPrimary, 0.07)}`,
            }}>
              <VerifiedUserOutlined sx={{ fontSize: { xs: 22, sm: 28 } }} />
            </Box>
            <Box sx={{ minWidth: 0 }}>
              <Eyebrow sx={{ letterSpacing: '0.2em', mb: 0.5 }}>{t('login.eyebrow')}</Eyebrow>
              <Typography component="h1" sx={{ fontSize: 'clamp(28px, 3.4vw, 38px)', fontWeight: 700, lineHeight: 1.08, letterSpacing: '-0.03em' }}>
                {t('login.welcome')}
              </Typography>
              <Typography color="text.secondary" sx={{ mt: 0.75, fontSize: { xs: 14, sm: 15 }, lineHeight: 1.4 }}>{t('login.subtitle')}</Typography>
            </Box>
          </Stack>

          <Box component="form" onSubmit={submit} noValidate>
            <Stack spacing={{ xs: 2.25, sm: 2.5 }}>
              <FormTextField<LoginForm> name="email" control={control} topLabel required fullWidth type="email" autoComplete="username"
                label={t('login.form.email')} placeholder={t('login.form.emailPlaceholder')} sx={fieldSx} />
              <FormTextField<LoginForm> name="password" control={control} topLabel required fullWidth autoComplete="current-password"
                type={showSenha ? 'text' : 'password'} label={t('login.form.password')} errorParams={{ min: PASSWORD_MIN }} sx={fieldSx}
                InputProps={{
                  endAdornment: (
                    <InputAdornment position="end">
                      <IconButton aria-label={showSenha ? t('login.form.hidePassword') : t('login.form.showPassword')} onClick={toggleSenha} edge="end">
                        {showSenha ? <VisibilityOff fontSize="small" /> : <Visibility fontSize="small" />}
                      </IconButton>
                    </InputAdornment>
                  ),
                }} />

              <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" useFlexGap spacing={1}>
                <FormControlLabel control={<Checkbox size="small" />} label={t('login.form.keepConnected')} slotProps={{ typography: { fontSize: 14, color: 'text.primary' } }} />
                <Link component="button" type="button" underline="hover" onClick={() => toast.warning(t('login.forgotInfo'))}
                  sx={{ fontWeight: 700, fontSize: 14, color: 'primary.main' }}>
                  {t('login.form.forgotPassword')}
                </Link>
              </Stack>

              <Button type="submit" variant="contained" fullWidth disabled={loading} aria-busy={loading}
                sx={{
                  minHeight: { xs: 54, sm: 60 }, borderRadius: '14px', fontSize: 16, fontWeight: 700, justifyContent: 'space-between', px: 3,
                  boxShadow: `0 14px 35px ${alpha(atos.brandPrimary, 0.18)}`,
                  '@media (prefers-reduced-motion: no-preference)': {
                    transition: 'transform .2s ease, box-shadow .2s ease',
                    '&:hover': { transform: 'translateY(-2px)', boxShadow: `0 18px 40px ${alpha(atos.brandPrimary, 0.28)}` },
                    '&:hover .arrow': { transform: 'translateX(4px)' },
                  },
                  '& .arrow': { display: 'flex', transition: 'transform .2s ease' },
                }}>
                {loading ? <CircularProgress size={22} color="inherit" /> : <VerifiedUserOutlined />}
                <span>{loading ? t('login.form.submitting') : t('login.form.submit')}</span>
                {loading ? <Box sx={{ width: 24 }} /> : <Box component="span" className="arrow"><ArrowForward /></Box>}
              </Button>
            </Stack>
          </Box>
        </Paper>

        <Stack direction="row" alignItems="center" justifyContent="center" spacing={1} sx={{ mt: 2.5, color: 'text.secondary', textAlign: 'center' }}>
          <VerifiedUserOutlined sx={{ fontSize: 18 }} aria-hidden />
          <Typography variant="body2" sx={{ color: 'inherit' }}>{t('login.secure')}</Typography>
        </Stack>
      </Box>
    </Box>
  );
}
