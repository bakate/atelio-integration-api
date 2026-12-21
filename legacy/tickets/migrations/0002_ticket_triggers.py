from django.db import migrations

# Strictly later than the previous version, even when the clock is not. A tombstone never changes:
# returning OLD keeps it as it is, where an error would fail every bulk update that meets one.
VERSION_ON_UPDATE = """
CREATE FUNCTION ticket_new_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF OLD.deleted_at IS NOT NULL THEN
        RETURN OLD;
    END IF;
    NEW.updated_at := GREATEST(clock_timestamp(), OLD.updated_at + interval '1 microsecond');
    IF NEW.deleted_at IS NOT NULL THEN
        NEW.deleted_at := NEW.updated_at;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER ticket_new_version BEFORE UPDATE ON ticket
FOR EACH ROW EXECUTE FUNCTION ticket_new_version();
"""

# Returning NULL cancels the DELETE: the row stays, as the ticket's tombstone.
TOMBSTONE_ON_DELETE = """
CREATE FUNCTION ticket_keep_tombstone() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    UPDATE ticket SET deleted_at = clock_timestamp() WHERE id = OLD.id;
    RETURN NULL;
END;
$$;

CREATE TRIGGER ticket_keep_tombstone BEFORE DELETE ON ticket
FOR EACH ROW EXECUTE FUNCTION ticket_keep_tombstone();
"""


class Migration(migrations.Migration):
    dependencies = [("tickets", "0001_initial")]

    operations = [
        migrations.RunSQL(
            VERSION_ON_UPDATE,
            "DROP TRIGGER ticket_new_version ON ticket; DROP FUNCTION ticket_new_version;",
        ),
        migrations.RunSQL(
            TOMBSTONE_ON_DELETE,
            "DROP TRIGGER ticket_keep_tombstone ON ticket; DROP FUNCTION ticket_keep_tombstone;",
        ),
    ]
