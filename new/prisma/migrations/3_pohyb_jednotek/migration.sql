ALTER TABLE `akce` ADD COLUMN `odkud` INTEGER NULL;

DELETE duplicate FROM `cesta` duplicate
JOIN `cesta` original
  ON duplicate.start_x = original.start_x AND duplicate.start_y = original.start_y
  AND duplicate.target_x = original.target_x AND duplicate.target_y = original.target_y
  AND duplicate.id > original.id;

ALTER TABLE `cesta` MODIFY COLUMN `cesta` MEDIUMTEXT NOT NULL,
  ADD UNIQUE INDEX `cesta_smer` (`start_x`, `start_y`, `target_x`, `target_y`);
