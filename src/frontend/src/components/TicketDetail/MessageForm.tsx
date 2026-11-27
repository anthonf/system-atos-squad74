// Formulário de texto (resposta / nota): react-hook-form + Yup. Campo obrigatório com asterisco e erro sob o campo;
// na resposta ao cliente também é possível anexar arquivos ou imagens (<AttachmentField />).
import React from 'react';
import { Button, Stack } from '@mui/material';
import type { SxProps, Theme } from '@mui/material/styles';
import { Controller, useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import { MAX_FILES } from '../../attachments';
import AttachmentField from '../AttachmentField';
import FormTextField from '../form/FormTextField';

const messageSchema = yup.object({
  text: yup.string().trim().required('validation.required'),
  anexos: yup.mixed<File[]>().defined().test('max', 'validation.attachMax', (files?: File[]) => !files || files.length <= MAX_FILES),
});
type MessageFormValues = yup.InferType<typeof messageSchema>;

interface MessageFormProps {
  label: string;
  placeholder: string;
  submitLabel: string;
  onSubmit: (text: string, files: File[]) => void;
  allowAttachments?: boolean;
  startIcon?: React.ReactNode;
  buttonColor?: 'primary' | 'inherit';
  buttonSx?: SxProps<Theme>;
}

export default function MessageForm({
  label, placeholder, submitLabel, onSubmit, allowAttachments, startIcon, buttonColor = 'primary', buttonSx,
}: MessageFormProps) {
  const { control, handleSubmit, reset } = useForm<MessageFormValues>({
    resolver: yupResolver(messageSchema),
    mode: 'onTouched',
    defaultValues: { text: '', anexos: [] },
  });
  const submit = ({ text, anexos }: MessageFormValues) => {
    onSubmit(text, allowAttachments ? anexos : []);
    reset({ text: '', anexos: [] });
  };

  return (
    <Stack component="form" spacing={1.25} onSubmit={handleSubmit(submit)} noValidate>
      <FormTextField<MessageFormValues> name="text" control={control} required multiline minRows={3} fullWidth label={label} placeholder={placeholder} />
      {allowAttachments && (
        <Controller name="anexos" control={control} render={({ field }) => <AttachmentField value={field.value ?? []} onChange={field.onChange} />} />
      )}
      <Button type="submit" variant="contained" color={buttonColor} startIcon={startIcon}
        sx={{ alignSelf: { xs: 'stretch', sm: 'flex-start' }, ...buttonSx }}>{submitLabel}</Button>
    </Stack>
  );
}
