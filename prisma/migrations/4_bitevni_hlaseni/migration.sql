CREATE TABLE `bitevni_hlaseni` (
    `akce` INTEGER NOT NULL,
    `cas` INTEGER NOT NULL,
    `utocnik` INTEGER NOT NULL,
    `obrance` INTEGER NOT NULL,
    `mesto_utocnika` VARCHAR(100) NOT NULL,
    `mesto_obrance` VARCHAR(100) NOT NULL,
    `vitez` INTEGER NULL,
    `stesti` INTEGER NOT NULL,
    `kola` INTEGER NOT NULL,
    `ztraty_utocnika` JSON NOT NULL,
    `ztraty_obrance` JSON NOT NULL,
    `korist` JSON NOT NULL,

    INDEX `bitevni_hlaseni_utocnik_cas_idx`(`utocnik`, `cas`),
    INDEX `bitevni_hlaseni_obrance_cas_idx`(`obrance`, `cas`),
    PRIMARY KEY (`akce`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
