START TRANSACTION;
CREATE TABLE alerta_sla (
    id uuid NOT NULL,
    chamado_id integer NOT NULL,
    dimensao character varying(20) NOT NULL,
    nivel character varying(20) NOT NULL,
    prazo timestamp NOT NULL,
    avaliado_em timestamp NOT NULL,
    CONSTRAINT "PK_alerta_sla" PRIMARY KEY (id),
    CONSTRAINT ck_alerta_sla_dimensao CHECK (dimensao IN ('Resposta', 'Resolucao')),
    CONSTRAINT ck_alerta_sla_nivel CHECK (nivel IN ('Preventivo', 'Estouro')),
    CONSTRAINT "FK_alerta_sla_chamado_chamado_id" FOREIGN KEY (chamado_id) REFERENCES chamado (id)
);

CREATE TABLE alerta_sla_entrega (
    id uuid NOT NULL,
    alerta_sla_id uuid NOT NULL,
    destinatario_id integer NOT NULL,
    canal character varying(20) NOT NULL,
    status character varying(20) NOT NULL,
    tentativas integer NOT NULL,
    criado_em timestamp NOT NULL,
    proxima_tentativa_em timestamp,
    token_reserva uuid,
    reservada_ate timestamp,
    enviada_em timestamp,
    CONSTRAINT "PK_alerta_sla_entrega" PRIMARY KEY (id),
    CONSTRAINT ck_entrega_sla_canal CHECK (canal IN ('Painel', 'Email')),
    CONSTRAINT ck_entrega_sla_reserva CHECK (status <> 'Reservada' OR (token_reserva IS NOT NULL AND reservada_ate IS NOT NULL)),
    CONSTRAINT ck_entrega_sla_status CHECK (status IN ('Pendente', 'Reservada', 'Enviada', 'Falha')),
    CONSTRAINT ck_entrega_sla_tentativas CHECK (tentativas >= 0),
    CONSTRAINT "FK_alerta_sla_entrega_alerta_sla_alerta_sla_id" FOREIGN KEY (alerta_sla_id) REFERENCES alerta_sla (id),
    CONSTRAINT "FK_alerta_sla_entrega_usuario_destinatario_id" FOREIGN KEY (destinatario_id) REFERENCES usuario (id)
);

CREATE UNIQUE INDEX "IX_alerta_sla_chamado_id_dimensao_nivel" ON alerta_sla (chamado_id, dimensao, nivel);

CREATE UNIQUE INDEX "IX_alerta_sla_entrega_alerta_sla_id_destinatario_id_canal" ON alerta_sla_entrega (alerta_sla_id, destinatario_id, canal);

CREATE INDEX "IX_alerta_sla_entrega_canal_status_proxima_tentativa_em_reserv~" ON alerta_sla_entrega (canal, status, proxima_tentativa_em, reservada_ate);

CREATE INDEX "IX_alerta_sla_entrega_destinatario_id" ON alerta_sla_entrega (destinatario_id);

INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
VALUES ('20261124010930_AdicionarAlertasSla', '10.0.0');

COMMIT;

START TRANSACTION;
ALTER TABLE alerta_sla_entrega DROP CONSTRAINT ck_entrega_sla_status;

ALTER TABLE alerta_sla_entrega ADD CONSTRAINT ck_entrega_sla_status CHECK (status IN ('Pendente', 'Reservada', 'Enviada', 'Falha', 'Cancelada'));

INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
VALUES ('20261124012458_PermitirCancelamentoEntregaSla', '10.0.0');

COMMIT;

START TRANSACTION;
ALTER TABLE alerta_sla_entrega ADD lida_em timestamp;

CREATE INDEX "IX_alerta_sla_entrega_destinatario_id_canal_criado_em_id" ON alerta_sla_entrega (destinatario_id, canal, criado_em DESC, id DESC);

CREATE INDEX "IX_entrega_sla_painel_nao_lida" ON alerta_sla_entrega (destinatario_id) WHERE canal = 'Painel' AND lida_em IS NULL;

INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
VALUES ('20261124013830_AdicionarLeituraNotificacaoSla', '10.0.0');

COMMIT;

