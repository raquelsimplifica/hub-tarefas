# O meu gestor de tarefas

Um gestor de tarefas só teu: o dia, a semana, as prioridades, as rotinas e uma caixa de entrada.
Os dados ficam no teu Supabase. Ninguém mais lhes tem acesso.

O guia passo a passo, com tudo explicado, está em https://systems.raquelsimplifica.pt/tarefas

## Em resumo

1. No Supabase, cria um projeto, abre o **SQL Editor**, cola o conteúdo de `supabase.sql` e carrega em **Run**.
2. Publica na Vercel e preenche estas três variáveis:

| Nome | O que é |
|---|---|
| `SUPABASE_URL` | O endereço do teu projeto (`https://....supabase.co`) |
| `SUPABASE_SECRET_KEY` | A chave secreta (Settings → API Keys). Nunca a partilhes |
| `HUB_PASSWORD` | A palavra-passe para entrares no teu hub. Usa uma comprida, só para isto |

3. Abre o endereço do teu hub e entra com a tua palavra-passe.

## Google Calendar (opcional)

Junta na Vercel a variável `GOOGLE_CALENDARIOS` com o **endereço secreto em formato iCal** de cada calendário, um por linha.
Depois faz **Redeploy**. O hub só lê o calendário, não altera nada.

Um calendário chamado `Trabalho`, `Estratégico`, `Operacional`, `Rotinas`, `Estudos` ou `Família` ganha a sua própria cor.
Os restantes contam como compromissos.
