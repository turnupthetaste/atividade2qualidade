import { test as base, expect, type Locator, type Page, type Response } from "@playwright/test";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

export interface Student {
  ra: number;
  name: string;
}

// Dados de database/seed.sql, na ordem em que a API os devolve (ORDER BY name).
export const SEED_STUDENTS: Student[] = [
  { ra: 258001, name: "Ana Clara Silva" },
  { ra: 258002, name: "Bruno Henrique Santos" },
  { ra: 258003, name: "Camila Oliveira Souza" },
];

type InitialData = "seed" | "empty";

/**
 * Restaura o banco do projeto Docker exclusivo dos testes.
 * "seed": tabelas limpas + database/seed.sql (3 alunos).
 * "empty": tabelas limpas, sem nenhum aluno.
 */
function resetDatabase(initialData: InitialData) {
  const seed =
    initialData === "seed"
      ? readFileSync(resolve(__dirname, "../database/seed.sql"), "utf8")
      : "";
  const reset = spawnSync(
    "docker",
    [
      "compose",
      "-f",
      "compose.atividade-e2e.yml",
      "-p",
      "aula4-atividade-e2e",
      "exec",
      "-T",
      "database",
      "psql",
      "-U",
      "postgres",
      "-d",
      "atividade_e2e",
      "-v",
      "ON_ERROR_STOP=1",
    ],
    {
      cwd: resolve(__dirname, ".."),
      encoding: "utf8",
      input:
        "TRUNCATE enrollments, courses, students RESTART IDENTITY CASCADE;\n" +
        seed,
    },
  );
  if (reset.error || reset.status !== 0) {
    throw new Error(
      `Falha ao restaurar o banco E2E: ${reset.error?.message ?? reset.stderr}`,
    );
  }
}

export const test = base.extend<{ initialData: InitialData }>({
  // Pode ser trocado por cenário com test.use({ initialData: "empty" }).
  initialData: ["seed", { option: true }],
  page: async ({ page, initialData }, use) => {
    resetDatabase(initialData);
    await page.goto("/");
    await use(page);
  },
});
export { expect };

export const ui = (page: Page) => ({
  ra: page.getByLabel("RA", { exact: true }),
  name: page.getByLabel("Nome", { exact: true }),
  submit: page.getByRole("button", { name: "Cadastrar aluno" }),
  formMessage: page.getByTestId("form-message"),
  listSection: page.getByRole("region", { name: "Alunos cadastrados" }),
  listMessage: page.getByTestId("list-message"),
  rows: page.getByTestId("student-row"),
});

const isStudentsCall = (method: string) => (response: Response) =>
  new URL(response.url()).pathname === "/api/students" &&
  response.request().method() === method;

/** Aguarda a lista terminar de carregar com sucesso. */
export async function waitForList(page: Page) {
  const { listSection, listMessage } = ui(page);
  await expect(listMessage).toHaveAttribute("data-state", "success");
  await expect(listSection).toHaveAttribute("aria-busy", "false");
}

/** Confere, linha a linha, o conteúdo da tabela exibida ao usuário. */
export async function expectStudentsInTable(page: Page, students: Student[]) {
  const { rows } = ui(page);
  await expect(rows).toHaveCount(students.length);
  for (const [index, student] of students.entries()) {
    await expect(rows.nth(index).getByRole("cell")).toHaveText([
      String(student.ra),
      student.name,
    ]);
  }
}

/** Ordena como a API (ORDER BY name). */
export function sortByName(students: Student[]) {
  return [...students].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

export async function fillForm(page: Page, ra: string, name: string) {
  const { ra: raInput, name: nameInput } = ui(page);
  await raInput.fill(ra);
  await nameInput.fill(name);
}

/** Clica em "Cadastrar aluno" e devolve a resposta real do POST. */
export async function submitAndWaitPost(page: Page) {
  const post = page.waitForResponse(isStudentsCall("POST"));
  await ui(page).submit.click();
  return post;
}

/**
 * Cadastro bem-sucedido: aguarda o POST (201) e a nova consulta GET que
 * atualiza a lista, e devolve o corpo do POST.
 */
export async function registerStudent(page: Page, ra: string, name: string) {
  // Garante que a carga inicial terminou, para que o GET aguardado abaixo
  // seja a atualização provocada pelo cadastro.
  await waitForList(page);
  await fillForm(page, ra, name);
  const refresh = page.waitForResponse(isStudentsCall("GET"));
  const post = await submitAndWaitPost(page);
  expect(post.status()).toBe(201);
  await refresh;
  await expect(ui(page).formMessage).toHaveText("Aluno cadastrado com sucesso.");
  await expect(ui(page).formMessage).toHaveAttribute("data-state", "success");
  await waitForList(page);
  return (await post.json()) as Student;
}

/** Registra quantos POST /api/students o navegador enviou. */
export function trackPosts(page: Page) {
  const posts: string[] = [];
  page.on("request", (request) => {
    if (
      request.method() === "POST" &&
      new URL(request.url()).pathname === "/api/students"
    ) {
      posts.push(request.postData() ?? "");
    }
  });
  return posts;
}

/** Estado de validação nativa do campo (o que o navegador mostra ao usuário). */
export function validityOf(input: Locator) {
  return input.evaluate((el: HTMLInputElement) => ({
    valid: el.validity.valid,
    valueMissing: el.validity.valueMissing,
    rangeUnderflow: el.validity.rangeUnderflow,
    rangeOverflow: el.validity.rangeOverflow,
    stepMismatch: el.validity.stepMismatch,
    tooShort: el.validity.tooShort,
    customError: el.validity.customError,
    message: el.validationMessage,
  }));
}

/** Marca a janela atual; a marca some se a página for recarregada. */
export async function markWindow(page: Page) {
  await page.evaluate(() => {
    (window as unknown as { __e2eMarker?: boolean }).__e2eMarker = true;
  });
}

export async function windowStillMarked(page: Page) {
  return page.evaluate(
    () => (window as unknown as { __e2eMarker?: boolean }).__e2eMarker === true,
  );
}
