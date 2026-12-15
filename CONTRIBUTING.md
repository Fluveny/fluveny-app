# Contribuindo com o App do Fluveny

As decisões de arquitetura ficam no repositório de planejamento ([Fluveny/fluveny-planejamento](https://github.com/Fluveny/fluveny-planejamento)), e a gestão no [GitHub Projects](https://github.com/orgs/Fluveny/projects/12). Cada história do `epics.md` tem um card lá.

## Primeira vez

Precisa de [mise](https://mise.jdx.dev) (`brew install mise`) e do Docker ligado. Nada de JDK nem de Mongo: a API local vem da imagem.

```bash
git clone https://github.com/Fluveny/fluveny-app.git && cd fluveny-app
mise trust && mise install   # Node 24 e lefthook
mise run setup               # npm ci, gerador de tipos da API e hooks do git
cp .env.example .env.local
mise run api                 # API e Mongo em http://localhost:8080 (deixe rodando)
npx expo start --web         # em outro terminal: http://localhost:8081
```

- Se o `mise run api` disser que a imagem não existe, siga a mensagem: em geral, `npm run api:sync`. A imagem da API é pública no GHCR e não pede `docker login`.
- Se o Mongo parar com "exited with code 1", o kernel do Docker está na faixa 6.19 a 7.0.13, em que o `mongo:8` não sobe (SERVER-121912): confira com `docker info --format '{{.KernelVersion}}'` e atualize o Docker Desktop.
- Senha dos usuários de seed da API: `LOCAL_SEED_PASSWORD=... mise run api` (o compose lê o ambiente do terminal, não o `.env.local` do Expo).
- Sem Docker ou sem a API, `EXPO_PUBLIC_API_MOCK=1 npx expo start --web` abre o App com os mocks.
- Android: instale o APK de desenvolvimento do [README](README.md#android-eas) e rode `npx expo start`.

## Fluxo: push direto na `main`

- A `main` é o tronco e está sempre pronta para deploy. Desde 05/12, commit e push direto nela, sem branch nem PR.
- Antes do push, `mise run check` (abaixo). Depois, acompanhe a CI (`gh run list`) até `Verificação`, `Segredos` e `Deploy em homologação` passarem (AD-2). CI vermelha: conserte na hora, com um commit novo na `main`.
- Depois do push, mude o status da história no `sprint-status.yaml` do planejamento e mova o card no Project.

### Commits

- Mensagem: `<tipo>: <o que muda> (história X.Y)`, em português, por exemplo `feat: ambiente local em um comando (história 1.4)`. Tipos: `feat`, `fix`, `chore`, `docs`, `refactor`. Trabalho fora de uma história fica sem o número.
- Um commit por história (ou parte dela), com o que ela muda. Formatação em massa vai num commit só de formatação, separado do resto.
- O lefthook formata os arquivos staged com o Prettier a cada commit. A CI roda `mise run check`, que falha se algum arquivo estiver fora do formato (`mise run format` corrige).

## Antes do push

```bash
mise run check
```

É exatamente o que a CI roda (NFR13). O contrato da API só muda por `npm run api:sync`; rota nova no contrato pede um mock em `src/api/mocks/routes.ts`. Nunca edite o `openapi.json`, o `openapi.lock` nem o `schema.d.ts` à mão.
