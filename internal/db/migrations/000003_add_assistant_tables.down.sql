DROP TABLE IF EXISTS assistant_messages;
DROP TABLE IF EXISTS assistant_threads;
ALTER TABLE app_settings DROP COLUMN llm_assistant_model;
