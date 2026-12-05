# Especificação de Segurança — SINCRA (Payload-First Security TDD)

## 1. Invariantes de Dados e Controlo de Acesso
1. **Imutabilidade Histórica**: Os registos em `movements` e `audit_logs` são *append-only* (`update` e `delete` absolutamente bloqueados para qualquer perfil, incluindo `Administrador`). Documentos em `inventory` nunca podem ser eliminados (`delete: false`); a baixa patrimonial ocorre exclusivamente via estado `Abatido` (estado terminal bloqueado contra edições futuras).
2. **Bootstrap Único e Irreversível**: O primeiro `Administrador` só pode ser criado se `/system/bootstrap` ainda não existir, com utilizador autenticado e email verificado (`email_verified == true`), criando atomicamente `/system/bootstrap`, `/users/{uid}`, `/units/{unitId}` e `/audit_logs/{logId}` no mesmo `writeBatch`. Após a criação, `/system/bootstrap` fica permanentemente bloqueado (`create/update/delete: false`).
3. **Proibição de Auto-Escalada e Auto-Edição**: Nenhum `Administrador` pode modificar o próprio documento em `/users/{uid}` (`targetUid != request.auth.uid`), impedindo alteração do próprio perfil ou estado. Utilizadores sem perfil `Administrador` não podem criar nem editar documentos em `/users`.
4. **Isolamento por Unidade (`Operador`)**: Um `Operador` ativo só lê, cria e movimenta registos pertencentes à sua `unidadeId` (`resource.data.unidadeId == userUnitId()` ou `userUnitId() in resource.data.unitScopeIds` nas movimentações). Operações sobre `units` e `users` são proibidas ao `Operador`.
5. **Perfil `Auditor` (Leitura Institucional e Sigilo PII)**: O `Auditor` apenas possui permissão de leitura (`get`, `list`) em dados institucionais (`units`, `inventory`, `movements`, `audit_logs`). Leituras diretas às coleções com PII pessoal (`users`, `personnel`) são negadas ao `Auditor` nas regras do servidor, e campos nominais exibidos em UI/CSV são mascarados.

## 2. Os 12 Payloads Maliciosos ("Dirty Dozen")
1. **P01 — Shadow Field Injection em `inventory`**: `POST` com campo extra não autorizado (`isVerified: true`). Esperado: `PERMISSION_DENIED`.
2. **P02 — Email Não Verificado no Bootstrap**: Utilizador com `email_verified: false` tenta criar `/system/bootstrap` e tornar-se `Administrador`. Esperado: `PERMISSION_DENIED`.
3. **P03 — Race Condition / Re-Bootstrap**: Tentativa de sobrescrever ou recriar `/system/bootstrap` após o 1.º Admin existir. Esperado: `PERMISSION_DENIED`.
4. **P04 — Auto-Escalada de Privilégios em `users`**: `Operador` tenta atualizar o próprio documento `/users/{uid}` para `role: 'Administrador'`. Esperado: `PERMISSION_DENIED`.
5. **P05 — Auto-Edição pelo Administrador**: `Administrador` tenta atualizar o próprio documento `/users/{adminUid}`. Esperado: `PERMISSION_DENIED`.
6. **P06 — Alteração Histórica de Movimento**: `Administrador` tenta executar `update` num documento existente em `movements`. Esperado: `PERMISSION_DENIED`.
7. **P07 — Eliminação de Registo de Auditoria**: `Administrador` tenta executar `delete` em `audit_logs`. Esperado: `PERMISSION_DENIED`.
8. **P08 — Eliminação de Bem no Inventário**: `Administrador` tenta executar `delete` em `inventory`. Esperado: `PERMISSION_DENIED`.
9. **P09 — Acesso Cross-Unit por Operador**: `Operador` da Unidade A tenta ler ou movimentar um bem da Unidade B. Esperado: `PERMISSION_DENIED`.
10. **P10 — Escrita por Auditor**: `Auditor` tenta criar um bem em `inventory` ou uma movimentação em `movements`. Esperado: `PERMISSION_DENIED`.
11. **P11 — Leitura de PII por Auditor**: `Auditor` tenta listar `users` ou ler `personnel`. Esperado: `PERMISSION_DENIED`.
12. **P12 — Resource Poisoning & Timestamp Forjado**: Envio de ID inválido (`../admin` ou string > 128 chars) ou `createdAt` forjado no cliente em vez de `request.time`. Esperado: `PERMISSION_DENIED`.
