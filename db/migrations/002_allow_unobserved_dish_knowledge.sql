ALTER TABLE dish_knowledge
  DROP CONSTRAINT IF EXISTS dish_knowledge_observation_count_check;

ALTER TABLE dish_knowledge
  ADD CONSTRAINT dish_knowledge_observation_count_check CHECK (observation_count >= 0);
