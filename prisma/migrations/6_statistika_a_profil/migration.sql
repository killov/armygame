ALTER TABLE `users` ADD COLUMN `profil` VARCHAR(1000) NOT NULL DEFAULT '';
ALTER TABLE `stat` ADD COLUMN `mest` INTEGER NOT NULL DEFAULT 0;

UPDATE `stat` st JOIN (
    SELECT `stat` AS id, SUM(`mest`) AS mest
    FROM `users`
    WHERE `stat` > 0
    GROUP BY `stat`
) u ON u.id = st.id
SET st.mest = u.mest;
