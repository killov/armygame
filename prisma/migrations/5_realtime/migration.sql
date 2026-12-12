CREATE INDEX `chat_u1_u2_id_idx` ON `chat`(`u1`, `u2`, `id`);

CREATE TABLE `realtime_cursor` (
    `id` INTEGER NOT NULL,
    `seq` BIGINT NOT NULL,
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

INSERT INTO `realtime_cursor` (`id`, `seq`) VALUES (1, 0);

CREATE TABLE `realtime_event` (
    `id` BIGINT NOT NULL,
    `userId` INTEGER NOT NULL,
    `kind` VARCHAR(16) NOT NULL,
    `data` JSON NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    INDEX `realtime_event_userId_id_idx`(`userId`, `id`),
    INDEX `realtime_event_createdAt_idx`(`createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
