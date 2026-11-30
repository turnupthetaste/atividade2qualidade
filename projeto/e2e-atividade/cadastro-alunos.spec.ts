import {
  test,
  expect,
  ui,
  SEED_STUDENTS,
  sortByName,
  waitForList,
  expectStudentsInTable,
  fillForm,
  submitAndWaitPost,
  registerStudent,
  trackPosts,
  validityOf,
  markWindow,
  windowStillMarked,
} from "./support";

// Cada teste começa com o banco restaurado (fixture `page` de support.ts):
// por padrão, os 3 alunos de database/seed.sql.

test.describe("listagem", () => {
  test("exibe os alunos existentes no banco ao abrir a página", async ({ page }) => {
    await waitForList(page);
    await expect(ui(page).listMessage).toHaveText("");
    await expectStudentsInTable(page, SEED_STUDENTS);
  });
});

test.describe("cadastro válido", () => {
  test("cadastra, exibe sucesso, atualiza a tabela sem recarregar e limpa o formulário", async ({ page }) => {
    const student = { ra: 900001, name: "Diego Martins" };
    const { ra, name, formMessage } = ui(page);

    await waitForList(page);
    await markWindow(page);

    await test.step("cadastro e mensagem de sucesso", async () => {
      const created = await registerStudent(page, String(student.ra), student.name);
      expect(created).toEqual(student);
      await expect(formMessage).toHaveText("Aluno cadastrado com sucesso.");
    });

    await test.step("tabela atualizada sem recarregar a página", async () => {
      await expectStudentsInTable(page, sortByName([...SEED_STUDENTS, student]));
      expect(await windowStillMarked(page)).toBe(true);
    });

    await test.step("formulário limpo", async () => {
      await expect(ra).toHaveValue("");
      await expect(name).toHaveValue("");
      await expect(ra).toBeFocused();
    });
  });

  test("mantém o aluno cadastrado após recarregar a página", async ({ page }) => {
    const student = { ra: 900002, name: "Fernanda Lima" };
    await registerStudent(page, String(student.ra), student.name);

    await page.reload();
    await waitForList(page);
    await expectStudentsInTable(page, sortByName([...SEED_STUDENTS, student]));
  });

  test("aceita valores nos limites e remove espaços das extremidades do nome", async ({ page }) => {
    const maxRa = { ra: 2147483647, name: "Edu" };
    const minRa = { ra: 1, name: "N".repeat(100) };

    expect(await registerStudent(page, String(maxRa.ra), "   Edu   ")).toEqual(maxRa);
    expect(await registerStudent(page, String(minRa.ra), minRa.name)).toEqual(minRa);

    await expectStudentsInTable(page, sortByName([...SEED_STUDENTS, maxRa, minRa]));
  });
});

test.describe("validação local (nenhuma requisição é enviada)", () => {
  const requiredCases = [
    { title: "RA vazio", ra: "", name: "Aluno Sem RA", empty: ["ra"] },
    { title: "Nome vazio", ra: "900010", name: "", empty: ["name"] },
    { title: "RA e Nome vazios", ra: "", name: "", empty: ["ra", "name"] },
  ] as const;

  for (const scenario of requiredCases) {
    test(`campos obrigatórios: impede o cadastro com ${scenario.title}`, async ({ page }) => {
      const posts = trackPosts(page);
      const fields = ui(page);
      await waitForList(page);

      await fillForm(page, scenario.ra, scenario.name);
      await fields.submit.click();

      for (const field of scenario.empty) {
        expect(await validityOf(fields[field])).toMatchObject({
          valid: false,
          valueMissing: true,
          message: expect.stringMatching(/\S/),
        });
      }
      expect(posts).toHaveLength(0);
      await expect(fields.formMessage).toHaveText("");
      await expect(fields.ra).toHaveValue(scenario.ra);
      await expect(fields.name).toHaveValue(scenario.name);
      await expectStudentsInTable(page, SEED_STUDENTS);
    });
  }

  const invalidRaCases = [
    { title: "negativo", value: "-5", flag: "rangeUnderflow" },
    { title: "zero", value: "0", flag: "rangeUnderflow" },
    { title: "decimal", value: "1.5", flag: "stepMismatch" },
    { title: "maior que 2147483647", value: "2147483648", flag: "rangeOverflow" },
  ] as const;

  for (const scenario of invalidRaCases) {
    test(`RA inválido: rejeita valor ${scenario.title} (${scenario.value})`, async ({ page }) => {
      const posts = trackPosts(page);
      const { ra, submit, formMessage } = ui(page);
      await waitForList(page);

      await fillForm(page, scenario.value, "Aluno RA Inválido");
      await submit.click();

      expect(await validityOf(ra)).toMatchObject({
        valid: false,
        [scenario.flag]: true,
        message: expect.stringMatching(/\S/),
      });
      expect(posts).toHaveLength(0);
      await expect(formMessage).toHaveText("");
      await expect(ra).toHaveValue(scenario.value);
      await expectStudentsInTable(page, SEED_STUDENTS);
    });
  }

  const invalidNameCases = [
    { title: "com 2 caracteres", value: "Al", customError: false },
    { title: "com 2 caracteres entre espaços", value: "   Al   ", customError: true },
    { title: "somente com espaços", value: "      ", customError: true },
  ] as const;

  for (const scenario of invalidNameCases) {
    test(`Nome inválido: rejeita nome ${scenario.title}`, async ({ page }) => {
      const posts = trackPosts(page);
      const { name, submit, formMessage } = ui(page);
      await waitForList(page);

      await fillForm(page, "900020", scenario.value);
      await submit.click();

      const validity = await validityOf(name);
      expect(validity).toMatchObject({ valid: false, message: expect.stringMatching(/\S/) });
      if (scenario.customError) {
        // Regra da aplicação: o tamanho é medido após remover os espaços das extremidades.
        expect(validity).toMatchObject({
          customError: true,
          message: "Informe um nome com pelo menos 3 caracteres.",
        });
      }
      expect(posts).toHaveLength(0);
      await expect(formMessage).toHaveText("");
      await expectStudentsInTable(page, SEED_STUDENTS);
    });
  }
});

test.describe("RA duplicado", () => {
  test("rejeita o cadastro, exibe o erro da API, mantém os campos e permite corrigir", async ({ page }) => {
    const { ra, name, submit, formMessage } = ui(page);
    const duplicated = SEED_STUDENTS[0];
    await waitForList(page);

    await test.step("rejeição com mensagem de erro", async () => {
      await fillForm(page, String(duplicated.ra), "Outro Aluno");
      const response = await submitAndWaitPost(page);
      expect(response.status()).toBe(409);

      await expect(formMessage).toHaveText(
        "Não foi possível cadastrar o aluno. Já existe um estudante com este RA.",
      );
      await expect(formMessage).toHaveAttribute("data-state", "error");
    });

    await test.step("campos preenchidos e tabela inalterada", async () => {
      await expect(ra).toHaveValue(String(duplicated.ra));
      await expect(name).toHaveValue("Outro Aluno");
      await expect(submit).toBeEnabled();
      await expectStudentsInTable(page, SEED_STUDENTS);
    });

    await test.step("recuperação: corrige o RA e conclui o cadastro", async () => {
      const fixed = { ra: 900030, name: "Outro Aluno" };
      expect(await registerStudent(page, String(fixed.ra), fixed.name)).toEqual(fixed);
      await expectStudentsInTable(page, sortByName([...SEED_STUDENTS, fixed]));
    });
  });
});

test.describe("lista vazia", () => {
  test.use({ initialData: "empty" });

  test('exibe "Nenhum aluno cadastrado." quando não há alunos', async ({ page }) => {
    await waitForList(page);
    await expect(ui(page).listMessage).toHaveText("Nenhum aluno cadastrado.");
    await expect(ui(page).rows).toHaveCount(0);
  });

  test("remove a mensagem de lista vazia após o primeiro cadastro", async ({ page }) => {
    const student = { ra: 900040, name: "Primeiro Aluno" };
    await waitForList(page);
    await expect(ui(page).listMessage).toHaveText("Nenhum aluno cadastrado.");

    await registerStudent(page, String(student.ra), student.name);

    await expect(ui(page).listMessage).toHaveText("");
    await expectStudentsInTable(page, [student]);
  });
});
