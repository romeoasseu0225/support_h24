-- Verrouille l'API de données de Supabase.
--
-- Supabase publie automatiquement chaque table du schéma `public` via son API
-- REST, accessible avec la clé « publishable » — une clé faite pour être vue.
-- Sans RLS, cette clé suffirait à lire les comptes, les sessions et les jetons
-- chiffrés des canaux.
--
-- RLS activée et AUCUNE politique : les rôles `anon` et `authenticated` de
-- l'API ne voient plus rien. L'application n'est pas concernée : Prisma se
-- connecte avec le rôle propriétaire `postgres`, qui contourne RLS.
--
-- Toute nouvelle table devra recevoir la même ligne dans sa migration.

ALTER TABLE "User" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Session" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Client" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Contact" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Blocker" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CadenceRule" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "FollowUpTask" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "MilestoneTemplate" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ClientMilestone" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "WhatsappImport" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AiAnalysis" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SatisfactionResponse" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ActivityLog" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AppSetting" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ChannelConnection" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PushSubscription" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "UserGroup" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "UserGroupMember" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ClientMerchant" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ProactiveAlert" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "MerchantDaily" ENABLE ROW LEVEL SECURITY;

-- Créée par Prisma Migrate avant la première migration : exposée elle aussi.
ALTER TABLE "_prisma_migrations" ENABLE ROW LEVEL SECURITY;
