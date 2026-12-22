# Case study — SalesOps Industrial Demo

## Visão geral

O SalesOps Industrial Demo é uma aplicação web demonstrativa para organizar a rotina comercial B2B: carteira, oportunidades, cotações, pedidos, atividades e indicadores. O objetivo é mostrar como dados comerciais podem ser convertidos em uma rotina de acompanhamento mais clara para vendedores e gestores.

Todos os registros da demonstração são sintéticos. Nomes, usuários, documentos e valores não representam clientes, pedidos ou resultados reais.

## Problema abordado

Em operações B2B, a informação comercial costuma ficar distribuída entre ERP, planilhas e contatos individuais. Isso dificulta responder perguntas simples: quais oportunidades precisam de ação, quais clientes estão sem acompanhamento e como a carteira evolui.

## Solução demonstrada

O produto concentra as principais entidades comerciais e restringe a informação de acordo com o perfil de acesso.

| Área | Demonstração |
| --- | --- |
| Dashboard | Receita e margem contra a meta, funil, rankings e alertas |
| Clientes | Contexto comercial, scores calculados por regra e registro de atividades |
| Pipeline | Acompanhamento de oportunidades por etapa |
| Cotações e pedidos | Consulta detalhada do fluxo comercial |
| Perfis | Permissões para administrador, gerente e vendedor |
| Relatórios | Exportação de dados de demonstração |

## Percurso de demonstração

1. Acessar a aplicação com o usuário administrador de demonstração.
2. Abrir o dashboard executivo e analisar os indicadores apresentados.
3. Consultar a lista de clientes.
4. Abrir um cliente e registrar uma atividade de follow-up.
5. Navegar para pipeline, cotações, pedidos e relatórios.

O teste E2E em `tests/e2e/critical-path.spec.ts` cobre o caminho de login, abertura de cliente e criação de atividade.

## Decisões técnicas

| Tema | Decisão |
| --- | --- |
| Aplicação | Next.js com TypeScript e App Router |
| Banco da demonstração | Turso/libSQL com Drizzle ORM |
| Autenticação | Auth.js e allowlist de contas `@demo.local` |
| Acesso a dados | Regras de perfil aplicadas no servidor: o vendedor não recebe custo, margem nem alerta de margem, e não alcança a carteira de outro |
| Qualidade | Testes unitários para regras, consultas, validações e exportação; fluxo E2E com Playwright |

## Regras que os dados precisam respeitar

A base sintética é gerada em relação à data de execução. Os testes a recriam em oito datas, entre elas dia 1, dia 31, janeiro e fim de fevereiro, e conferem em todas:

- a última compra é a do último pedido não cancelado;
- prospecto não tem pedido, e o território corresponde ao estado do cliente;
- o andamento do pedido combina com a idade: há pedidos em cada status, o do próprio dia não foi enviado e nenhum com mais de 40 dias continua em andamento;
- a última atividade e o alerta de inatividade da oportunidade saem das atividades registradas, e nenhuma foi concluída antes de a oportunidade existir;
- a probabilidade da oportunidade aberta cresce com o estágio, e só negócio ganho ou perdido tem 100% ou 0%;
- oportunidade e cotação ganhas têm pedido do mesmo cliente e do mesmo valor.

Outras regras são testadas em uma data só:

- pedido cancelado não conta como receita no dashboard, na lista de clientes, no resumo do cliente e nos relatórios de clientes e territórios, nem entra nos scores;
- com filtro de território, a receita é comparada com a meta do território; com filtro de segmento, que não tem meta, o percentual não aparece.

As faixas de probabilidade por estágio são premissas da demonstração, não taxas de conversão medidas. O formulário e a mudança de estágio usam as mesmas faixas.

As metas são calculadas pelas premissas do gerador, não por vendas reais. Por isso o percentual da meta ilustra a tela e não mede desempenho.

## Como gerar as capturas do portfólio

Com as dependências instaladas:

```bash
npm run db:migrate
npm run db:seed -- --full
npm run db:score:demo
npm run build
npx playwright install chromium
npm run capture:portfolio
```

O workflow `Build portfolio assets` faz o mesmo no GitHub, sob demanda.

As imagens serão salvas em `docs/portfolio/images/`. O comando utiliza exclusivamente a base local `local.db` e as credenciais públicas de demonstração. Antes de publicar uma imagem, confirme que ela contém apenas os dados sintéticos do seed.

## Limites da demonstração

- As datas ficam fixas depois da carga: a demonstração precisa ser recarregada de tempos em tempos para os indicadores continuarem atuais.
- No início do mês, os recortes curtos (3 meses e ano atual) comparam um mês incompleto com a meta cheia.
- Os scores são regras determinísticas; não houve validação com dados reais.

Esta é uma aplicação de portfólio. A autenticação, o controle de acesso e a estrutura de dados foram implementados para demonstrar decisões de produto e engenharia; uma operação com dados reais exige revisão de segurança, hospedagem, monitoramento e requisitos próprios.
