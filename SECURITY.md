# Segurança do painel SPPM

## Publicar as regras do Realtime Database (obrigatório)

O código do painel é público e contém o endereço do banco. A proteção real
são as regras do Firebase — sem publicá-las, qualquer pessoa pode ler e
gravar os dados, e o Firebase continuará enviando e-mails de alerta.

Console do Firebase → projeto SPPM → Realtime Database → Regras → colar o
conteúdo de `database.rules.json` → **Publicar**.

Efeito: somente usuários autenticados no Firebase Auth acessam `sppm/`;
todo o restante do banco fica fechado. O painel já sincroniza apenas depois
do login, então a demonstração e o uso normal não são afetados.

## Checklist do responsável pelo projeto

1. Publicar as regras acima e confirmar o login em sppm.online/app.
2. Em Realtime Database → Dados → `sppm/users`, apagar qualquer campo
   `pass`/`password` antigo. Senhas nunca devem ser gravadas no banco nem
   reutilizadas; troque qualquer senha que já tenha ficado exposta.
3. Manter no Firebase Auth apenas contas de pessoas autorizadas; remover
   contas de teste e ativar a verificação de e-mail.
4. Não inserir credenciais de câmera (RTSP com senha) no painel.
5. Próxima etapa de endurecimento: custom claims (`admin`) no Firebase Auth
   e regras por papel (somente admin grava `users`, `stations` e `config`),
   além de Firebase App Check.

## O que o código já faz

- Nenhuma leitura da nuvem antes do login; sincronização encerrada no logout.
- Lista de usuários sincronizada apenas para administradores.
- Gravações exigem sessão autenticada e removem campos de senha.
- Sem usuário/senha padrão e sem concessão de acesso por cache local.
- Simulação de demonstração roda apenas na sessão, sem gravar no Firebase.
