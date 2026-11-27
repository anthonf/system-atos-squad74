// Tela de login com fundo animado, mantendo a autenticação real e o fluxo de ativação existentes.
import React, { useState } from 'react';
import {
  Alert, Box, Button, Checkbox, CircularProgress, FormControlLabel, IconButton, InputAdornment, Link, Paper, Stack, Typography,
} from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import { useTranslation } from 'react-i18next';
import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import { toast } from 'sonner';
import { ArrowForward, DarkModeOutlined, LightModeOutlined, VerifiedUserOutlined, Visibility, VisibilityOff } from '@mui/icons-material';
import { login } from '../auth';
import { notifyApiError } from '../notify';
import FormTextField from './form/FormTextField';
import LanguageSwitcher from './LanguageSwitcher';
import { BrandMark, Eyebrow } from './ui';
import AnimatedBackground from './Login/AnimatedBackground';
import type { Session, ThemeMode } from '../types';

const loginSchema = yup.object({
  email: yup.string().trim().required('validation.required').email('validation.email'),
  password: yup.string().required('validation.required'),
});
type LoginForm = yup.InferType<typeof loginSchema>;

interface LoginScreenProps {
  onLogin: (session: Session) => void;
  themeMode: ThemeMode;
  setThemeMode: (mode: ThemeMode) => void;
  /** Mensagem exibida depois que o funcionário conclui a ativação da credencial. */
  activationSuccess?: boolean;
}

export default function LoginScreen({ onLogin, themeMode, setThemeMode, activationSuccess = false }: LoginScreenProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { atos } = theme;
  const [loading, setLoading] = useState(false);
  const [showSenha, setShowSenha] = useState(false);

  const { control, handleSubmit } = useForm<LoginForm>({
    resolver: yupResolver(loginSchema),
    mode: 'onTouched',
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = async ({ email, password }: LoginForm) => {
    setLoading(true);
    try { onLogin(await login(email, password)); }
    catch (error) { notifyApiError(error, t('api.generic')); }
    finally { setLoading(false); }
  };

  const glass = (opacity: number) => alpha(atos.surfaceBase, opacity);
  const fieldSx = {
    '& .MuiOutlinedInput-root': { borderRadius: '16px', bgcolor: alpha(atos.textPrimary, 0.035) },
    '& .MuiOutlinedInput-input': { py: '21px', px: '20px', fontSize: 16 },
  };

  return (
    <Box sx={{
      position: 'relative', minHeight: '100vh', '@supports (min-height: 100dvh)': { minHeight: '100dvh' },
      display: 'flex', flexDirection: 'column', bgcolor: 'background.default', overflow: 'hidden',
    }}>
      <AnimatedBackground />

      <Stack component="header" direction="row" alignItems="center" justifyContent="space-between" flexWrap="wrap" useFlexGap spacing={1}
        sx={{ position: 'relative', zIndex: 2, px: { xs: 2, sm: 4.25 }, py: { xs: 2, sm: 3.25 } }}>
        <BrandMark onDark={themeMode === 'dark'} width={150} />
        <Stack direction="row" alignItems="center" spacing={1.25}>
          <Box sx={{ bgcolor: glass(0.7), backdropFilter: 'blur(8px)', borderRadius: 1 }}><LanguageSwitcher /></Box>
          <Button variant="outlined" onClick={() => setThemeMode(themeMode === 'light' ? 'dark' : 'light')}
            startIcon={themeMode === 'light' ? <DarkModeOutlined /> : <LightModeOutlined />} aria-label={t('login.themeToggleAria')}
            sx={{ borderRadius: 999, height: 40, px: 2.25, fontSize: 13, bgcolor: glass(0.6), backdropFilter: 'blur(8px)' }}>
            {themeMode === 'light' ? t('login.themeDark') : t('login.themeLight')}
          </Button>
        </Stack>
      </Stack>

      <Box component="main" sx={{ position: 'relative', zIndex: 1, flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', px: { xs: 2, sm: 3 }, pt: 1, pb: 4 }}>
        <Paper elevation={0} sx={{
          position: 'relative', overflow: 'hidden', width: 'min(100%, 720px)', p: { xs: '34px 25px', sm: '48px 56px', md: '56px 60px' },
          borderRadius: { xs: '27px', sm: '38px' }, border: 1, borderColor: 'divider', bgcolor: glass(0.86), backdropFilter: 'blur(28px)',
          boxShadow: theme.palette.mode === 'dark' ? '0 32px 90px rgba(0,0,0,0.45)' : '0 32px 90px rgba(24,24,30,0.12)',
        }}>
          <Box aria-hidden sx={{ position: 'absolute', top: 0, left: '18%', width: '64%', height: '1px', background: `linear-gradient(90deg, transparent, ${alpha(atos.brandText, 0.7)}, transparent)` }} />

          <Stack direction="row" alignItems={{ xs: 'flex-start', sm: 'center' }} spacing={{ xs: 2, sm: 3 }} sx={{ mb: { xs: 3.5, sm: 5 } }}>
            <Box aria-hidden sx={{
              width: { xs: 52, sm: 72 }, height: { xs: 52, sm: 72 }, flexShrink: 0, borderRadius: '50%', display: 'grid', placeItems: 'center',
              bgcolor: atos.brandPrimary, color: atos.onBrand, boxShadow: `0 0 0 8px ${alpha(atos.brandPrimary, 0.07)}`,
            }}>
              <VerifiedUserOutlined sx={{ fontSize: { xs: 24, sm: 32 } }} />
            </Box>
            <Box sx={{ minWidth: 0 }}>
              <Eyebrow sx={{ letterSpacing: '0.2em', mb: 0.5 }}>{t('login.eyebrow')}</Eyebrow>
              <Typography component="h1" sx={{ fontSize: 'clamp(31px, 4vw, 46px)', fontWeight: 700, lineHeight: 1.08, letterSpacing: '-0.03em' }}>
                {t('login.welcome')}
              </Typography>
              <Typography color="text.secondary" sx={{ mt: 1, fontSize: { xs: 14, sm: 17 }, lineHeight: 1.4 }}>{t('login.subtitle')}</Typography>
            </Box>
          </Stack>

          {activationSuccess && <Alert severity="success" sx={{ mb: 3 }}>{t('activation.success')}</Alert>}

          <Box component="form" onSubmit={handleSubmit(onSubmit)} noValidate>
            <Stack spacing={{ xs: 2.5, sm: 3.25 }}>
              <FormTextField<LoginForm> name="email" control={control} topLabel required fullWidth type="email" autoComplete="username"
                label={t('login.form.email')} placeholder={t('login.form.emailPlaceholder')} sx={fieldSx} />
              <FormTextField<LoginForm> name="password" control={control} topLabel required fullWidth autoComplete="current-password"
                type={showSenha ? 'text' : 'password'} label={t('login.form.password')} sx={fieldSx}
                InputProps={{
                  endAdornment: (
                    <InputAdornment position="end">
                      <IconButton aria-label={showSenha ? t('login.form.hidePassword') : t('login.form.showPassword')} onClick={() => setShowSenha((value) => !value)} edge="end">
                        {showSenha ? <VisibilityOff fontSize="small" /> : <Visibility fontSize="small" />}
                      </IconButton>
                    </InputAdornment>
                  ),
                }} />

              <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" useFlexGap spacing={1}>
                <FormControlLabel control={<Checkbox size="small" checked disabled />} label={t('login.form.keepConnected')} slotProps={{ typography: { fontSize: 14, color: 'text.secondary' } }} />
                <Link component="button" type="button" underline="hover" onClick={() => toast.warning(t('login.forgotInfo'))}
                  sx={{ fontWeight: 700, fontSize: 14, color: 'primary.main' }}>
                  {t('login.form.forgotPassword')}
                </Link>
              </Stack>

              <Button type="submit" variant="contained" fullWidth disabled={loading} aria-busy={loading}
                sx={{
                  minHeight: { xs: 62, sm: 70 }, borderRadius: '16px', fontSize: 17, fontWeight: 700, justifyContent: 'space-between', px: 3.5,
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

        <Stack direction="row" alignItems="center" justifyContent="center" spacing={1} sx={{ mt: 3, color: 'text.secondary', textAlign: 'center' }}>
          <VerifiedUserOutlined sx={{ fontSize: 18 }} aria-hidden />
          <Typography variant="body2" sx={{ color: 'inherit' }}>{t('login.secure')}</Typography>
        </Stack>
      </Box>
    </Box>
  );
}
