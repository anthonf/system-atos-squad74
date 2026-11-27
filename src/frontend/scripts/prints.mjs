// Gera os prints (PNG) das telas principais nos temas claro e escuro, para anexar ao PR do Design System.
//
// Antes:   npm install && npx playwright install chromium
// Rodar:   npm run dev (em outro terminal; suba a API também se quiser a tela de usuários com dados) e depois npm run prints
// Saída:   pasta ./prints  (login, fila, detalhe, relatórios e usuários, em -claro e -escuro)
//
// Variáveis opcionais: PRINTS_URL (padrão http://localhost:5173), PRINTS_DIR, PRINTS_ADMIN (e-mail começando com "admin"), PRINTS_PASSWORD.
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';

const BASE = process.env.PRINTS_URL ?? 'http://localhost:5173';
const OUT = process.env.PRINTS_DIR ?? 'prints';
const EMAIL = process.env.PRINTS_ADMIN ?? 'admin@atoscapital.com';
const PASSWORD = process.env.PRINTS_PASSWORD ?? 'senha1234';

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch();

for (const tema of ['claro', 'escuro']) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript(() => window.localStorage.setItem('atos_lang', 'pt')); // prints em português
  const page = await context.newPage();
  const shot = (nome) => page.screenshot({ path: `${OUT}/${nome}-${tema}.png` });
  const settle = () => page.waitForTimeout(700); // carregamento da tela + animações

  await page.goto(BASE);
  if (tema === 'escuro') await page.getByRole('button', { name: 'Alternar tema claro e escuro' }).click();
  await settle();
  await shot('login');

  await page.getByLabel(/E-mail corporativo/).fill(EMAIL);
  await page.locator('input[type="password"]').fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForURL('**/chamados');
  await settle();
  await shot('fila');

  await page.getByRole('button', { name: /^Abrir chamado/ }).first().click();
  await settle();
  await shot('detalhe');
  await page.getByRole('button', { name: 'Voltar' }).click();

  await page.getByRole('link', { name: 'Relatórios' }).click();
  await settle();
  await shot('relatorios');

  await page.getByRole('link', { name: 'Cadastro de usuários' }).click();
  await settle();
  await shot('usuarios');

  await context.close();
}

await browser.close();
console.log(`Prints salvos em ./${OUT}`);
