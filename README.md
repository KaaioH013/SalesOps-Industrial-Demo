<div align="center">

# SalesOps Industrial

**Sistema demonstrativo de inteligência e operação comercial B2B**

Uma carteira organizada. Contexto por cliente. A próxima ação sempre visível.

[Ver o case técnico](docs/portfolio/CASE_STUDY.md) · [Executar localmente](#executar-localmente) · [Manual técnico](docs/portfolio/RUNBOOK.md)

</div>

> **Projeto de portfólio.** Nomes, documentos, usuários, valores e indicadores são sintéticos. A aplicação não contém dados comerciais reais e não é uma solução de produção validada.

![Dashboard do SalesOps Industrial, com dados sintéticos](docs/portfolio/images/dashboard-demo.png)

## O problema

Na operação comercial B2B, o contexto fica distribuído entre planilhas, ERP e registros individuais. Acompanhamento de clientes e oportunidades passa a exigir várias consultas. O SalesOps Industrial demonstra uma forma de organizar esse fluxo em uma aplicação web com controles de acesso.

## O produto

| Experiência | O que demonstra |
| --- | --- |
| **Dashboard** | Receita e margem contra a meta, funil, rankings e alertas. |
| **Clientes** | Contexto comercial, histórico, scores calculados por regra e registro de atividades. |
| **Pipeline** | Acompanhamento de oportunidades por etapa. |
| **Cotações e pedidos** | Consulta do fluxo comercial. |
| **Perfis** | Permissões de administrador, gerente e vendedor. |
| **Relatórios** | Exportação em CSV, dentro do escopo de cada perfil. |

<table>
  <tr>
    <td width="50%"><img src="docs/portfolio/images/customers-demo.png" alt="Carteira de clientes sintética"><br><b>Carteira de clientes</b><br>Consulta e organização da informação comercial.</td>
    <td width="50%"><img src="docs/portfolio/images/customer-detail-demo.png" alt="Detalhe de cliente e histórico de atividades sintéticos"><br><b>Contexto de cliente</b><br>Histórico e acompanhamento da próxima ação.</td>
  </tr>
</table>

## Engenharia da solução

```mermaid
flowchart LR
    U["Usuário demo"] --> APP["Next.js / App Router"]
    APP --> AUTH["Auth.js / sessão"]
    APP --> S["Server Actions / regras de acesso"]
    AUTH --> S
    S --> ORM["Drizzle ORM"]
    ORM --> DB[("libSQL / Turso")]
```

- **Interface:** Next.js, React e TypeScript.
- **Dados:** Turso/libSQL e Drizzle ORM.
- **Autenticação e autorização:** Auth.js; papéis e organização da sessão aplicados no servidor. O vendedor fica limitado à própria carteira e não recebe custo, margem nem alerta de margem.
- **Qualidade:** Vitest e Playwright. Um teste percorre as respostas entregues ao vendedor (consultas, páginas e CSV) em busca de custo ou margem. O fluxo E2E cobre login, consulta de cliente e criação de atividade. O CI roda lint, tipos, testes e build.

A base completa é determinística para uma mesma data: **350 clientes, 2.500 pedidos e 5.000 itens sintéticos**, distribuídos nos 24 meses anteriores à execução. As metas vêm das premissas do próprio gerador (volume e ticket esperados), então ficar perto de 100% da meta é uma característica do cenário, não um resultado comercial.

### Decisão de arquitetura

A demo utiliza libSQL e políticas no servidor, em vez de Supabase/Postgres com RLS. A decisão reduziu a dependência de infraestrutura para o exercício demonstrativo, mas não substitui isolamento no banco nem uma revisão de segurança necessária para dados reais.

## Executar localmente

Requisitos: Node.js 20+ e npm. O modo local não exige Turso nem Vercel.

```bash
git clone https://github.com/KaaioH013/SalesOps-Industrial-Demo.git
cd SalesOps-Industrial-Demo
npm ci
cp .env.example .env
```

Configure o banco local e segredos próprios no `.env`, conforme o [manual técnico](docs/portfolio/RUNBOOK.md#instalação-local). Depois:

```bash
npm run db:migrate
npm run db:seed -- --full
npm run db:score:demo
npm run dev
```

Sem `-- --full`, o seed cria só o conjunto mínimo do teste E2E, sem pedidos no dashboard.

Abra `http://localhost:3000`. A página inicial é a landing de portfólio; o acesso à aplicação começa em `/login`. As [credenciais demo públicas](docs/portfolio/RUNBOOK.md#credenciais-demo) são exclusivas para o ambiente de demonstração.

## Validar o projeto

```bash
npm run lint
npm run typecheck
npm run test
npm run test:e2e
```

Para executar o E2E, prepare o banco local e instale o Chromium do Playwright seguindo o [manual](docs/portfolio/RUNBOOK.md#qualidade-e-testes). Lint, tipos, testes unitários e build também rodam no CI a cada pull request.

## Documentação

| Material | Conteúdo |
| --- | --- |
| [Case study](docs/portfolio/CASE_STUDY.md) | Problema, decisões técnicas, percurso e limites. |
| [Manual técnico](docs/portfolio/RUNBOOK.md) | Ambiente, seeds, credenciais demo, testes, segurança e deploy. |

---

**Caio Santana** · Sales Operations, automação e inteligência de dados  
[GitHub](https://github.com/KaaioH013) · [LinkedIn](https://www.linkedin.com/in/caio-santana-3443a3189/)
