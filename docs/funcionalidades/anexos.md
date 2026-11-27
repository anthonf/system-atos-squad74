# Anexos (RF11)

Upload e download de anexos em chamados, disponíveis para o portal e para a equipe.

## Contrato

As rotas usam JWT ou API key conforme a policy `PortalOuEquipe`:

| Rota | Comportamento |
|---|---|
| `POST /api/chamados/{codigoPublico}/anexos` | `multipart/form-data` com `arquivos` (1 a 5 por envio) e `interacaoId` opcional; responde `201` com `AnexoDto[]` |
| `GET /api/chamados/{codigoPublico}/anexos/{anexoId}` | stream com `Content-Disposition: attachment` e `Cache-Control: private, no-store` |

O cliente não recebe anexo de nota interna nem de outro grupo. Anexos de nota interna aparecem somente para a equipe; para o cliente, a API responde `404`.

## Limites e validação

A seção `Anexos` em `appsettings.json` define:

| Configuração | Padrão |
|---|---|
| `MaxTamanhoArquivoBytes` | 10 MB |
| `MaxArquivosPorEnvio` | 5 |
| `MaxTamanhoTotalPorEnvioBytes` | 25 MB |
| `MaxAnexosPorChamado` | 20 |
| `MaxTamanhoTotalPorChamadoBytes` | 50 MB |
| `ExtensoesPermitidas` | imagens, PDF, texto, log, CSV, DOCX, XLSX e PPTX |

- O MIME é derivado da extensão no servidor; o `Content-Type` enviado pelo cliente é ignorado.
- O antivírus usa implementação nula por padrão; substituir `IAntivirusScanner` por um adaptador ClamAV em produção.
- Rate limit: 20 envios por minuto por usuário (fallback por IP).
- Em Docker, definir `Anexos__DiretorioRaiz` como volume persistente.

## Frontend

O modal de abertura e os formulários da equipe usam `AttachmentPicker` (`src/frontend/src/components/AttachmentPicker.tsx`) e `src/frontend/src/attachments.ts` para validar extensão, tamanho, quantidade, total e duplicidade antes do envio.

`enviarAnexos()` em `src/frontend/src/api.ts` monta o `FormData` e envia por `XMLHttpRequest` (`src/frontend/src/upload.ts`), mantendo o JWT em memória, renovação única em `401` e progresso opcional. `baixarAnexo()` obtém o blob autenticado e dispara o download com o nome do DTO.

Limites no cliente: 5 arquivos e 25 MB por envio, 10 MB por arquivo, mesmas extensões permitidas no backend. Formatos e limites têm textos pt/en/es em `attachments.*`.

## Referências

- [README do backend](../../src/backend/README.md)
- [Funcionalidades](README.md)
- [API](../api/README.md)
