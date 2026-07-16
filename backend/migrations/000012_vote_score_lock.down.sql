-- Restore the original (unlocked) recount from 000011.
CREATE OR REPLACE FUNCTION recompute_vote_score() RETURNS trigger AS $$
DECLARE
    t votable_type;
    vid UUID;
BEGIN
    IF TG_OP = 'DELETE' THEN t := OLD.votable_type; vid := OLD.votable_id;
    ELSE t := NEW.votable_type; vid := NEW.votable_id; END IF;

    IF t = 'post' THEN
        UPDATE community_posts SET score =
            COALESCE((SELECT sum(value) FROM votes WHERE votable_type='post' AND votable_id=vid), 0)
        WHERE id = vid;
    ELSIF t = 'comment' THEN
        UPDATE comments SET score =
            COALESCE((SELECT sum(value) FROM votes WHERE votable_type='comment' AND votable_id=vid), 0)
        WHERE id = vid;
    ELSIF t = 'material' THEN
        UPDATE course_materials SET score =
            COALESCE((SELECT sum(value) FROM votes WHERE votable_type='material' AND votable_id=vid), 0)
        WHERE id = vid;
    END IF;
    RETURN NULL;
END $$ LANGUAGE plpgsql;
