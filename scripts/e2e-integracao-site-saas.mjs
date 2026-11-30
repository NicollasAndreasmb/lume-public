#!/usr/bin/env node
/**
 * Arquivo: scripts/e2e-integracao-site-saas.mjs
 *
 * Objetivo:
 * E2E de navegador (Playwright/Chromium) do fluxo integrado em produção:
 * Website → Entrar → SaaS (/c/<slug>) → login real → contexto da clínica →
 * tentativa de abrir o slug de outra clínica → retorno ao Website.
 * Usa só contas FICTÍCIAS (arquivo de credenciais fora do repositório).
 *
 * Uso (o Playwright vem do projeto lume-website, que já o tem instalado):
 *   NODE_PATH=../website/node_modules WEBSITE_URL=https://lume-website-three.vercel.app \
 *   SAAS_URL=https://lumeclinicas.vercel.app DEMO_CREDENTIALS=/caminho/demo-credenciais.json \
 *   node scripts/e2e-integracao-site-saas.mjs
 */

import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
function loadChromium() {
  for (const name of ['playwright', '@playwright/test']) {
    try { return require(name).chromium; } catch { /* tenta o próximo */ }
  }
  throw new Error('Playwright não encontrado (defina NODE_PATH para um node_modules que o tenha).');
}
const chromium = loadChromium();

const WEBSITE = process.env.WEBSITE_URL;
const SAAS = process.env.SAAS_URL;
const creds = JSON.parse(readFileSync(process.env.DEMO_CREDENTIALS, 'utf8'));
const user = (clinic, role) => creds.users.find(u => u.clinic === clinic && u.role === role);

let failures = 0;
const check = (ok, msg) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`);
  if (!ok) failures++;
};

const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });

async function newPage() {
  const context = await browser.newContext({ locale: 'pt-BR' });
  const page = await context.newPage();
  page.problems = [];
  page.on('console', m => { if (m.type() === 'error') page.problems.push(m.text()); });
  page.on('pageerror', e => page.problems.push(String(e)));
  return { context, page };
}

async function login(page, u) {
  await page.locator('input[type="email"]').fill(u.email);
  await page.locator('#login-senha').fill(u.password);
  await page.locator('form button[type="submit"]').first().click();
  await page.getByTestId('nav-clinic-name').first().waitFor({ timeout: 20000 });
}

// 1. Website → Entrar → SaaS com o link da clínica.
{
  const { context, page } = await newPage();
  await page.goto(WEBSITE, { waitUntil: 'domcontentloaded' });
  await page.locator('header a[href="/entrar"]').first().click();
  await page.waitForURL(/\/entrar$/);
  check(true, 'Website: botão Entrar abre /entrar');
  const goHref = await page.getByRole('link', { name: /Ir para o login/ }).getAttribute('href');
  check(goHref === `${SAAS}/`, `Website: "Ir para o login" aponta para ${goHref}`);
  await page.locator('#clinic-link').fill('demo-aurora');
  await page.getByRole('button', { name: /Continuar/ }).click();
  await page.waitForURL(`${SAAS}/c/demo-aurora`, { timeout: 20000 });
  check(true, 'Website → SaaS em /c/demo-aurora');
  await page.getByText('Entrar — Clínica Demo Aurora').waitFor({ timeout: 15000 });
  check(true, 'SaaS: tela de login mostra o contexto "Clínica Demo Aurora" (resolvido no banco)');
  check(await page.getByTestId('back-to-website').getAttribute('href') === WEBSITE, 'SaaS: link "Voltar ao site" na tela de login');

  await login(page, user('demo-aurora', 'admin'));
  check((await page.getByTestId('nav-clinic-name').first().textContent()) === 'Clínica Demo Aurora', 'login real → menu mostra a clínica da sessão');
  check(page.url() === `${SAAS}/c/demo-aurora`, `URL após login: ${page.url()}`);

  await page.getByRole('button', { name: /^Pacientes/ }).first().click();
  await page.getByText('Paciente Fictício A1').first().waitFor({ timeout: 15000 });
  const body = await page.locator('body').innerText();
  check(body.includes('Paciente Fictício A1') && !body.includes('Paciente Fictício G1'), 'Pacientes: só os da Aurora');

  await page.getByTestId('nav-back-to-website').first().click();
  await page.waitForURL(u => u.toString().startsWith(WEBSITE), { timeout: 20000 });
  check(true, 'SaaS → "Site da L.U.M.E." volta ao Website');
  check(page.problems.filter(p => /Content Security Policy|Refused/i.test(p)).length === 0, `sem violações de CSP (${page.problems.length} erro(s) de console no total)`);
  if (page.problems.length) console.log('     console:', page.problems.slice(0, 5));
  await context.close();
}

// 2. Slug de outra clínica na barra de endereço não dá acesso a ela.
{
  const { context, page } = await newPage();
  await page.goto(`${SAAS}/c/demo-girassol`, { waitUntil: 'domcontentloaded' });
  await page.getByText('Entrar — Clínica Demo Girassol').waitFor({ timeout: 15000 });
  await login(page, user('demo-aurora', 'aplicador'));
  await page.waitForURL(`${SAAS}/c/demo-aurora`, { timeout: 15000 });
  check(true, 'usuário da Aurora entrando por /c/demo-girassol é levado para /c/demo-aurora');
  check((await page.getByTestId('nav-clinic-name').first().textContent()) === 'Clínica Demo Aurora', 'contexto continua sendo a clínica do usuário');
  await page.getByRole('button', { name: /^Pacientes/ }).first().click();
  await page.getByText('Paciente Fictício A1').first().waitFor({ timeout: 15000 });
  const body = await page.locator('body').innerText();
  check(!body.includes('Paciente Fictício G'), 'nenhum paciente da Girassol aparece');

  await page.getByRole('button', { name: /^Sair/ }).first().click();
  await page.locator('#login-senha').waitFor({ timeout: 15000 });
  check(true, 'Sair encerra a sessão e volta ao login');
  await context.close();
}

// 3. Senha errada não entra.
{
  const { context, page } = await newPage();
  await page.goto(`${SAAS}/`, { waitUntil: 'domcontentloaded' });
  await page.locator('input[type="email"]').fill(user('demo-girassol', 'admin').email);
  await page.locator('#login-senha').fill('senha-errada-123');
  await page.locator('form button[type="submit"]').first().click();
  await page.waitForTimeout(4000);
  check(await page.getByTestId('nav-clinic-name').count() === 0, 'senha errada não autentica');
  await context.close();
}

await browser.close();
console.log(failures === 0 ? '\nE2E_INTEGRACAO_OK' : `\n${failures} FALHA(S)`);
process.exit(failures === 0 ? 0 : 1);
