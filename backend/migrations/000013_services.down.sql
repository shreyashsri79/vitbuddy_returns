-- Restore the 000012 trigger (without mess_menu branch).
CREATE OR REPLACE FUNCTION recompute_vote_score() RETURNS trigger AS $$
DECLARE
    t votable_type;
    vid UUID;
BEGIN
    IF TG_OP = 'DELETE' THEN t := OLD.votable_type; vid := OLD.votable_id;
    ELSE t := NEW.votable_type; vid := NEW.votable_id; END IF;

    IF t = 'post' THEN
        PERFORM 1 FROM community_posts WHERE id = vid FOR UPDATE;
        UPDATE community_posts SET score =
            COALESCE((SELECT sum(value) FROM votes WHERE votable_type='post' AND votable_id=vid), 0)
        WHERE id = vid;
    ELSIF t = 'comment' THEN
        PERFORM 1 FROM comments WHERE id = vid FOR UPDATE;
        UPDATE comments SET score =
            COALESCE((SELECT sum(value) FROM votes WHERE votable_type='comment' AND votable_id=vid), 0)
        WHERE id = vid;
    ELSIF t = 'material' THEN
        PERFORM 1 FROM course_materials WHERE id = vid FOR UPDATE;
        UPDATE course_materials SET score =
            COALESCE((SELECT sum(value) FROM votes WHERE votable_type='material' AND votable_id=vid), 0)
        WHERE id = vid;
    END IF;
    RETURN NULL;
END $$ LANGUAGE plpgsql;

DROP TABLE IF EXISTS lost_found_items CASCADE;
DROP TYPE IF EXISTS lf_status;
DROP TYPE IF EXISTS lf_kind;
DROP TABLE IF EXISTS chat_messages;
DROP TABLE IF EXISTS chat_threads;
DROP TABLE IF EXISTS marketplace_listings;
DROP TYPE IF EXISTS listing_category;
DROP TYPE IF EXISTS listing_status;
DROP TABLE IF EXISTS cab_trip_members;
DROP TABLE IF EXISTS cab_trips;
DROP TYPE IF EXISTS trip_status;
DROP TABLE IF EXISTS mess_menus;
DROP TYPE IF EXISTS meal_type;
DROP TABLE IF EXISTS faculty_reviews;
DROP TABLE IF EXISTS faculty;
