-- Prise de main sur un dossier : qui intervient dessus en ce moment.
--
-- Deux colonnes NULLABLES et rien d'autre : la migration s'applique sur une
-- table déjà peuplée sans valeur par défaut à inventer, et un dossier existant
-- démarre logiquement sans main levée.
--
-- La clé étrangère est en ON DELETE SET NULL : supprimer un compte libère les
-- dossiers qu'il occupait, au lieu de les laisser verrouillés au nom de
-- quelqu'un qui n'existe plus — auquel cas plus personne ne pourrait les rendre.

-- AlterTable
ALTER TABLE `Client` ADD COLUMN `claimedAt` DATETIME(3) NULL,
    ADD COLUMN `claimedById` VARCHAR(191) NULL;

-- AddForeignKey
ALTER TABLE `Client` ADD CONSTRAINT `Client_claimedById_fkey` FOREIGN KEY (`claimedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;