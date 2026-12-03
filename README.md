# Controle Financeiro Familiar

Sistema completo de gestão financeira familiar feito **exclusivamente com HTML5, CSS3 e JavaScript puro**.
Não precisa de backend, banco SQL, PHP, Node.js ou instalação de dependências: todos os dados ficam no
navegador, em um banco **IndexedDB**.

## Como abrir

1. Descompacte a pasta do projeto.
2. Abra o terminal na pasta e inicie um servidor local simples:

   ```bash
   python3 -m http.server 8080
   ```

3. Acesse **http://localhost:8080/** no navegador (Chrome, Edge, Firefox ou Safari atualizados).

> Abrir o `index.html` com duplo clique também funciona na maioria dos navegadores, mas o servidor local
> garante o comportamento correto do IndexedDB e dos módulos.

Na primeira visita, use **Carregar dados de exemplo** para explorar o sistema com 4 meses de lançamentos
ou comece do zero cadastrando receitas, despesas e contas.

Na barra lateral (ou no menu **Mais** do celular), o botão **Baixar aplicativo** baixa o pacote ZIP completo.
O sistema também possui manifesto e service worker: quando aberto por `localhost` ou HTTPS, navegadores
compatíveis podem oferecer a opção **Instalar aplicativo** no menu do navegador.

## Módulos

| Módulo | O que faz |
| --- | --- |
| **Painel** | 8 indicadores (receitas, despesas, saldo, renda comprometida, dívidas, cartões, contas próximas e reserva), 5 gráficos, alertas automáticos e últimos lançamentos. |
| **Receitas** | Cadastro, edição, exclusão, filtros por mês/categoria e busca. |
| **Despesas** | CRUD com forma de pagamento, tipo (fixa/variável), recorrência, cartão e parcelas; aviso de possível duplicidade. |
| **Cartões** | Cadastro de cartões com limite, dia de fechamento e vencimento; faturas por competência, parcelas e compras futuras. |
| **Contas a pagar** | Contas mensais com vencimento, status (pago/em aberto/atrasada), pagamento que gera despesa vinculada e recorrências automáticas. |
| **Dívidas** | Saldo devedor, juros, parcelas, pagamentos e evolução do saldo. |
| **Orçamento** | Limites por categoria com acompanhamento de gasto, restante e estouro. |
| **Tesourão** | Visão consolidada do caixa do mês, entradas, saídas e o que sobra. |
| **Reserva** | Depósitos, retiradas, saldo acumulado e meta de reserva de emergência. |
| **Auditoria** | Índice de saúde financeira (0 a 100), alertas e economia potencial, sempre com base apenas nos dados reais cadastrados. |
| **Relatórios** | Diário, semanal, mensal, anual e personalizado, com comparação ao período anterior, exportação em **PDF** (impressão) e **Excel** (.xls). |
| **Dados e backup** | Backup/restauração em JSON, exportação CSV, dados de exemplo e limpeza protegida (exige digitar `APAGAR`). |

## Regras importantes

- Todos os valores são recalculados automaticamente a cada cadastro, edição ou exclusão.
- Valores monetários aceitam formatos como `1.234,56` e `1234.56`.
- Compras no cartão entram na fatura pela **data de competência** (respeitando o dia de fechamento) e são
  divididas em parcelas mensais; pagar a fatura **não duplica** a despesa.
- Contas marcadas como pagas geram **uma única** despesa vinculada; ao reabrir, essa despesa é removida.
- Previsto e pago ficam separados em todos os indicadores.
- Todas as ações relevantes são registradas no histórico (aba Dados e backup).

## Estrutura de arquivos

```
index.html      Estrutura da aplicação e ordem dos scripts
style.css       Tema escuro com verde esmeralda e responsividade
app.js          Utilitários, cálculos financeiros, UI, router e inicialização
database.js     Camada de acesso ao IndexedDB
charts.js       Gráficos em canvas (barras, linhas, área e rosca), sem bibliotecas
dashboard.js    Painel e indicadores
receitas.js     Módulo de receitas
despesas.js     Módulo de despesas
cartoes.js      Cartões e faturas
contas.js       Contas a pagar
dividas.js      Dívidas
orcamento.js    Orçamento por categoria
tesourao.js     Tesourão
reserva.js      Reserva de emergência
auditoria.js    Auditoria e índice de saúde
relatorios.js   Relatórios e exportações
backup.js       Backup, CSV, limpeza e dados de exemplo
```

## Observações

- Os dados ficam salvos no IndexedDB do navegador usado. Limpar os dados do site apaga o banco — faça
  backup em JSON periodicamente.
- A exportação em PDF usa a impressão do navegador (escolha "Salvar como PDF").
- O layout funciona em desktop (barra lateral) e celular (navegação inferior).
- O arquivo `dados-exemplo.json` é um backup JSON compatível para testar a restauração.
- O arquivo `controle-financeiro-app.zip` é o pacote baixável pelo botão **Baixar aplicativo**.
