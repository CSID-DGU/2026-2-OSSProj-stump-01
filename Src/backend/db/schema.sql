\restrict dbmate

-- Dumped from database version 17.11 (Debian 17.11-1.pgdg13+2)
-- Dumped by pg_dump version 18.6

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: postgis; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS postgis WITH SCHEMA public;


--
-- Name: EXTENSION postgis; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION postgis IS 'PostGIS geometry and geography spatial types and functions';


--
-- Name: assign_tree_codes(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.assign_tree_codes() RETURNS integer
    LANGUAGE plpgsql
    AS $$
DECLARE
    assigned integer;
BEGIN
    WITH last_seq AS (
        SELECT district, COALESCE(MAX(split_part(code, '-', 2)::integer), 0) AS seq
        FROM trees WHERE code IS NOT NULL GROUP BY district
    ),
    numbered AS (
        SELECT t.id,
               dc.code || '-' || lpad((COALESCE(ls.seq, 0) + row_number() OVER (
                   PARTITION BY t.district
                   ORDER BY t.road_name NULLS LAST, ST_X(t.location::geometry), ST_Y(t.location::geometry), t.id
               ))::text, 5, '0') AS new_code
        FROM trees t
        JOIN district_codes dc ON dc.district = t.district
        LEFT JOIN last_seq ls ON ls.district = t.district
        WHERE t.code IS NULL
    )
    UPDATE trees SET code = numbered.new_code FROM numbered WHERE trees.id = numbered.id;
    GET DIAGNOSTICS assigned = ROW_COUNT;

    WITH last_no AS (
        SELECT COALESCE(road_name, dong, district) AS place, MAX(place_no) AS no
        FROM trees WHERE place_no IS NOT NULL GROUP BY 1
    ),
    numbered AS (
        SELECT t.id,
               COALESCE(ln.no, 0) + row_number() OVER (
                   PARTITION BY COALESCE(t.road_name, t.dong, t.district)
                   ORDER BY t.code NULLS LAST, t.id
               ) AS new_no
        FROM trees t
        LEFT JOIN last_no ln ON ln.place = COALESCE(t.road_name, t.dong, t.district)
        WHERE t.place_no IS NULL
    )
    UPDATE trees SET place_no = numbered.new_no FROM numbered WHERE trees.id = numbered.id;

    RETURN assigned;
END;
$$;


--
-- Name: reset_tree_place_no(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.reset_tree_place_no() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF COALESCE(NEW.road_name, NEW.dong, NEW.district) IS DISTINCT FROM COALESCE(OLD.road_name, OLD.dong, OLD.district) THEN
        NEW.place_no := NULL;
    END IF;
    RETURN NEW;
END;
$$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: caregiver_applications; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.caregiver_applications (
    id bigint NOT NULL,
    user_id bigint NOT NULL,
    tree_id bigint NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    period_start date NOT NULL,
    period_end date NOT NULL,
    motivation text,
    reject_reason text,
    reviewed_by bigint,
    reviewed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    applicant_name text,
    contact_person text,
    headcount integer,
    postal_code character(5),
    address text,
    phone text,
    participation_type text,
    activity_plan text,
    organization_intro text,
    agreed_at timestamp with time zone,
    education_waived boolean DEFAULT false NOT NULL,
    CONSTRAINT caregiver_applications_headcount_check CHECK ((headcount > 0)),
    CONSTRAINT caregiver_applications_participation_type_check CHECK ((participation_type = ANY (ARRAY['individual'::text, 'company'::text, 'civic_group'::text, 'religious_group'::text, 'village_community'::text, 'other'::text]))),
    CONSTRAINT caregiver_applications_period CHECK ((period_end >= period_start)),
    CONSTRAINT caregiver_applications_reject_reason CHECK (((status <> 'rejected'::text) OR (reject_reason IS NOT NULL))),
    CONSTRAINT caregiver_applications_reviewed CHECK (((status <> ALL (ARRAY['approved'::text, 'rejected'::text])) OR ((reviewed_by IS NOT NULL) AND (reviewed_at IS NOT NULL)))),
    CONSTRAINT caregiver_applications_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text, 'ended'::text])))
);


--
-- Name: caregiver_applications_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.caregiver_applications ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.caregiver_applications_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: district_codes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.district_codes (
    district text NOT NULL,
    code character(5) NOT NULL
);


--
-- Name: email_verifications; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.email_verifications (
    email text NOT NULL,
    code_hash text NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    sent_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: monthly_reports; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.monthly_reports (
    id bigint NOT NULL,
    user_id bigint NOT NULL,
    agency text NOT NULL,
    status text DEFAULT 'submitted'::text NOT NULL,
    total_minutes integer NOT NULL,
    review_note text,
    reviewed_by bigint,
    reviewed_at timestamp with time zone,
    submitted_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT monthly_reports_reviewed CHECK (((status = 'submitted'::text) OR ((reviewed_by IS NOT NULL) AND (reviewed_at IS NOT NULL)))),
    CONSTRAINT monthly_reports_revision_note CHECK (((status <> 'revision_requested'::text) OR (review_note IS NOT NULL))),
    CONSTRAINT monthly_reports_status_check CHECK ((status = ANY (ARRAY['submitted'::text, 'approved'::text, 'revision_requested'::text]))),
    CONSTRAINT monthly_reports_total_minutes_check CHECK ((total_minutes >= 0))
);


--
-- Name: monthly_reports_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.monthly_reports ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.monthly_reports_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: notifications; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.notifications (
    id bigint NOT NULL,
    user_id bigint NOT NULL,
    type text NOT NULL,
    tree_id bigint,
    report_id bigint,
    title text NOT NULL,
    body text NOT NULL,
    read_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT notifications_report CHECK (((type <> 'report_resolved'::text) OR (report_id IS NOT NULL))),
    CONSTRAINT notifications_type_check CHECK ((type = ANY (ARRAY['application_result'::text, 'monthly_report_result'::text, 'rental_result'::text, 'report_resolved'::text, 'story_reaction'::text])))
);


--
-- Name: notifications_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.notifications ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.notifications_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: organization_members; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.organization_members (
    id bigint NOT NULL,
    organization_id bigint NOT NULL,
    user_id bigint NOT NULL,
    role text DEFAULT 'member'::text NOT NULL,
    joined_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT organization_members_role_check CHECK ((role = ANY (ARRAY['admin'::text, 'member'::text])))
);


--
-- Name: organization_members_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.organization_members ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.organization_members_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: organization_sections; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.organization_sections (
    id bigint NOT NULL,
    organization_id bigint NOT NULL,
    district text NOT NULL,
    place text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: TABLE organization_sections; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.organization_sections IS '단체 관심 구간. 단체 관리자가 추가·삭제하고, 그 구간의 돌보미 활동을 익명 합계로 본다(#143)';


--
-- Name: organization_sections_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.organization_sections ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.organization_sections_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: organizations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.organizations (
    id bigint NOT NULL,
    name text NOT NULL,
    invite_code text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: organizations_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.organizations ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.organizations_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: record_photos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.record_photos (
    id bigint NOT NULL,
    record_id bigint NOT NULL,
    url text NOT NULL,
    "position" smallint NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT record_photos_position_check CHECK ((("position" >= 1) AND ("position" <= 3)))
);


--
-- Name: record_photos_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.record_photos ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.record_photos_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: record_sessions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.record_sessions (
    record_id bigint NOT NULL,
    "position" smallint NOT NULL,
    start_time time without time zone NOT NULL,
    end_time time without time zone NOT NULL,
    CONSTRAINT record_sessions_check CHECK ((end_time > start_time)),
    CONSTRAINT record_sessions_position_check CHECK ((("position" >= 1) AND ("position" <= 6)))
);


--
-- Name: records; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.records (
    id bigint NOT NULL,
    tree_id bigint NOT NULL,
    user_id bigint NOT NULL,
    type text NOT NULL,
    recorded_at timestamp with time zone DEFAULT now() NOT NULL,
    photo_url text,
    location public.geography(Point,4326),
    verification text DEFAULT 'none'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    activity_date date,
    activity_kind text,
    duration_min integer,
    memo text,
    monthly_report_id bigint,
    CONSTRAINT records_activity_fields CHECK (((type <> 'activity'::text) OR ((activity_date IS NOT NULL) AND (duration_min IS NOT NULL)))),
    CONSTRAINT records_duration_min_check CHECK ((duration_min > 0)),
    CONSTRAINT records_report_not_in_monthly CHECK (((type = 'activity'::text) OR (monthly_report_id IS NULL))),
    CONSTRAINT records_type_check CHECK ((type = ANY (ARRAY['activity'::text, 'report'::text]))),
    CONSTRAINT records_verification_check CHECK ((verification = ANY (ARRAY['none'::text, 'location'::text, 'photo'::text])))
);


--
-- Name: records_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.records ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.records_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: rental_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.rental_items (
    id bigint NOT NULL,
    agency text NOT NULL,
    name text NOT NULL,
    stock integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT rental_items_stock_check CHECK ((stock >= 0))
);


--
-- Name: rental_items_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.rental_items ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.rental_items_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: rentals; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.rentals (
    id bigint NOT NULL,
    item_id bigint NOT NULL,
    user_id bigint NOT NULL,
    quantity integer DEFAULT 1 NOT NULL,
    status text DEFAULT 'requested'::text NOT NULL,
    handled_by bigint,
    handled_at timestamp with time zone,
    received_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    reject_reason text,
    CONSTRAINT rentals_handled CHECK (((status = 'requested'::text) OR ((handled_by IS NOT NULL) AND (handled_at IS NOT NULL)))),
    CONSTRAINT rentals_quantity_check CHECK ((quantity > 0)),
    CONSTRAINT rentals_received_at CHECK (((status = 'received'::text) = (received_at IS NOT NULL))),
    CONSTRAINT rentals_reject_reason CHECK (((status = 'rejected'::text) OR (reject_reason IS NULL))),
    CONSTRAINT rentals_status_check CHECK ((status = ANY (ARRAY['requested'::text, 'approved'::text, 'rejected'::text, 'received'::text])))
);


--
-- Name: rentals_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.rentals ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.rentals_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: reports; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.reports (
    id bigint NOT NULL,
    record_id bigint NOT NULL,
    record_type text DEFAULT 'report'::text NOT NULL,
    category text NOT NULL,
    urgency text NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    agency text NOT NULL,
    is_trusted boolean DEFAULT false NOT NULL,
    handled_by bigint,
    action_note text,
    inspected_at timestamp with time zone,
    resolved_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    reminded_at timestamp with time zone,
    CONSTRAINT reports_category_check CHECK ((category = ANY (ARRAY['leaning'::text, 'broken_branch'::text, 'pest'::text, 'withering'::text, 'other'::text]))),
    CONSTRAINT reports_inspected_at CHECK (((status = 'pending'::text) OR (inspected_at IS NOT NULL))),
    CONSTRAINT reports_record_type_check CHECK ((record_type = 'report'::text)),
    CONSTRAINT reports_resolved_at CHECK (((status = 'resolved'::text) = (resolved_at IS NOT NULL))),
    CONSTRAINT reports_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'inspecting'::text, 'resolved'::text]))),
    CONSTRAINT reports_urgency_check CHECK ((urgency = ANY (ARRAY['low'::text, 'high'::text])))
);


--
-- Name: reports_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.reports ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.reports_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: schema_migrations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.schema_migrations (
    version character varying NOT NULL
);


--
-- Name: stories; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.stories (
    id bigint NOT NULL,
    tree_name text,
    body text,
    photo_url text,
    is_public boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    tree_id bigint NOT NULL
);


--
-- Name: stories_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.stories ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.stories_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: story_entries; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.story_entries (
    id bigint NOT NULL,
    story_id bigint NOT NULL,
    body text NOT NULL,
    photo_url text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    user_id bigint NOT NULL,
    author_display text DEFAULT 'nickname'::text NOT NULL,
    is_public boolean DEFAULT true NOT NULL,
    CONSTRAINT story_entries_author_display_check CHECK ((author_display = ANY (ARRAY['real_name'::text, 'nickname'::text])))
);


--
-- Name: story_entries_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.story_entries ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.story_entries_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: story_reactions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.story_reactions (
    id bigint NOT NULL,
    story_entry_id bigint NOT NULL,
    kind text NOT NULL,
    body text,
    device_key text NOT NULL,
    reacted_on date DEFAULT ((now() AT TIME ZONE 'Asia/Seoul'::text))::date NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT story_reactions_body CHECK ((((kind = 'reply'::text) AND (body IS NOT NULL) AND ((char_length(body) >= 1) AND (char_length(body) <= 80))) OR ((kind = 'like'::text) AND (body IS NULL)))),
    CONSTRAINT story_reactions_kind_check CHECK ((kind = ANY (ARRAY['like'::text, 'reply'::text])))
);


--
-- Name: story_reactions_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.story_reactions ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.story_reactions_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: tree_arrivals; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tree_arrivals (
    user_id bigint NOT NULL,
    tree_id bigint NOT NULL,
    arrival_date date NOT NULL,
    arrived_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: trees; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.trees (
    id bigint NOT NULL,
    source_key text NOT NULL,
    species text NOT NULL,
    location public.geography(Point,4326) NOT NULL,
    agency text NOT NULL,
    district text NOT NULL,
    dong text,
    road_name text,
    address text,
    health_status text DEFAULT 'good'::text NOT NULL,
    status_updated_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    code text,
    place_no integer,
    CONSTRAINT trees_health_status_check CHECK ((health_status = ANY (ARRAY['good'::text, 'check'::text, 'urgent'::text])))
);


--
-- Name: COLUMN trees.code; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.trees.code IS '관리번호. 자치구코드-순번. assign_tree_codes()가 채운다';


--
-- Name: COLUMN trees.place_no; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.trees.place_no IS '나무 이름 번호. 같은 길(노선명·동·자치구 중 있는 것) 안의 순번. assign_tree_codes()가 채운다';


--
-- Name: trees_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.trees ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.trees_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: user_badges; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_badges (
    id bigint NOT NULL,
    user_id bigint NOT NULL,
    badge_code text NOT NULL,
    earned_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: user_badges_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.user_badges ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.user_badges_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.users (
    id bigint NOT NULL,
    email text NOT NULL,
    password_hash text NOT NULL,
    nickname text NOT NULL,
    real_name text,
    role text DEFAULT 'citizen'::text NOT NULL,
    agency text,
    education_completed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    birth_date date,
    phone text,
    postal_code character(5),
    address text,
    identity_ci_hash text,
    identity_verified_at timestamp with time zone,
    ranking_hidden boolean DEFAULT false NOT NULL,
    profile_photo_url text,
    CONSTRAINT users_officer_has_agency CHECK (((role <> 'officer'::text) OR (agency IS NOT NULL))),
    CONSTRAINT users_role_check CHECK ((role = ANY (ARRAY['citizen'::text, 'officer'::text])))
);


--
-- Name: users_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.users ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.users_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: volunteer_hours; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.volunteer_hours (
    id bigint NOT NULL,
    user_id bigint NOT NULL,
    monthly_report_id bigint NOT NULL,
    minutes integer NOT NULL,
    recorded_by bigint NOT NULL,
    recorded_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT volunteer_hours_minutes_check CHECK ((minutes > 0))
);


--
-- Name: volunteer_hours_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.volunteer_hours ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.volunteer_hours_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: weather; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.weather (
    date date NOT NULL,
    region text NOT NULL,
    precipitation_mm numeric(6,1) DEFAULT 0 NOT NULL,
    temp_avg numeric(4,1),
    temp_max numeric(4,1),
    is_heatwave boolean DEFAULT false NOT NULL
);


--
-- Name: caregiver_applications caregiver_applications_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.caregiver_applications
    ADD CONSTRAINT caregiver_applications_pkey PRIMARY KEY (id);


--
-- Name: district_codes district_codes_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.district_codes
    ADD CONSTRAINT district_codes_code_key UNIQUE (code);


--
-- Name: district_codes district_codes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.district_codes
    ADD CONSTRAINT district_codes_pkey PRIMARY KEY (district);


--
-- Name: email_verifications email_verifications_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_verifications
    ADD CONSTRAINT email_verifications_pkey PRIMARY KEY (email);


--
-- Name: monthly_reports monthly_reports_id_user_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.monthly_reports
    ADD CONSTRAINT monthly_reports_id_user_key UNIQUE (id, user_id);


--
-- Name: monthly_reports monthly_reports_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.monthly_reports
    ADD CONSTRAINT monthly_reports_pkey PRIMARY KEY (id);


--
-- Name: notifications notifications_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_pkey PRIMARY KEY (id);


--
-- Name: organization_members organization_members_org_user_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.organization_members
    ADD CONSTRAINT organization_members_org_user_key UNIQUE (organization_id, user_id);


--
-- Name: organization_members organization_members_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.organization_members
    ADD CONSTRAINT organization_members_pkey PRIMARY KEY (id);


--
-- Name: organization_sections organization_sections_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.organization_sections
    ADD CONSTRAINT organization_sections_pkey PRIMARY KEY (id);


--
-- Name: organization_sections organization_sections_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.organization_sections
    ADD CONSTRAINT organization_sections_unique UNIQUE (organization_id, district, place);


--
-- Name: organizations organizations_invite_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.organizations
    ADD CONSTRAINT organizations_invite_code_key UNIQUE (invite_code);


--
-- Name: organizations organizations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.organizations
    ADD CONSTRAINT organizations_pkey PRIMARY KEY (id);


--
-- Name: record_photos record_photos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.record_photos
    ADD CONSTRAINT record_photos_pkey PRIMARY KEY (id);


--
-- Name: record_photos record_photos_record_id_position_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.record_photos
    ADD CONSTRAINT record_photos_record_id_position_key UNIQUE (record_id, "position");


--
-- Name: record_sessions record_sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.record_sessions
    ADD CONSTRAINT record_sessions_pkey PRIMARY KEY (record_id, "position");


--
-- Name: records records_id_type_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.records
    ADD CONSTRAINT records_id_type_key UNIQUE (id, type);


--
-- Name: records records_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.records
    ADD CONSTRAINT records_pkey PRIMARY KEY (id);


--
-- Name: rental_items rental_items_agency_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rental_items
    ADD CONSTRAINT rental_items_agency_name_key UNIQUE (agency, name);


--
-- Name: rental_items rental_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rental_items
    ADD CONSTRAINT rental_items_pkey PRIMARY KEY (id);


--
-- Name: rentals rentals_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rentals
    ADD CONSTRAINT rentals_pkey PRIMARY KEY (id);


--
-- Name: reports reports_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reports
    ADD CONSTRAINT reports_pkey PRIMARY KEY (id);


--
-- Name: reports reports_record_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reports
    ADD CONSTRAINT reports_record_id_key UNIQUE (record_id);


--
-- Name: schema_migrations schema_migrations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.schema_migrations
    ADD CONSTRAINT schema_migrations_pkey PRIMARY KEY (version);


--
-- Name: stories stories_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stories
    ADD CONSTRAINT stories_pkey PRIMARY KEY (id);


--
-- Name: stories stories_tree_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stories
    ADD CONSTRAINT stories_tree_id_key UNIQUE (tree_id);


--
-- Name: story_entries story_entries_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.story_entries
    ADD CONSTRAINT story_entries_pkey PRIMARY KEY (id);


--
-- Name: story_reactions story_reactions_once_a_day; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.story_reactions
    ADD CONSTRAINT story_reactions_once_a_day UNIQUE (story_entry_id, device_key, reacted_on);


--
-- Name: story_reactions story_reactions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.story_reactions
    ADD CONSTRAINT story_reactions_pkey PRIMARY KEY (id);


--
-- Name: tree_arrivals tree_arrivals_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tree_arrivals
    ADD CONSTRAINT tree_arrivals_pkey PRIMARY KEY (user_id, tree_id, arrival_date);


--
-- Name: trees trees_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trees
    ADD CONSTRAINT trees_code_key UNIQUE (code);


--
-- Name: trees trees_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trees
    ADD CONSTRAINT trees_pkey PRIMARY KEY (id);


--
-- Name: trees trees_source_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trees
    ADD CONSTRAINT trees_source_key_key UNIQUE (source_key);


--
-- Name: user_badges user_badges_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_badges
    ADD CONSTRAINT user_badges_pkey PRIMARY KEY (id);


--
-- Name: user_badges user_badges_user_badge_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_badges
    ADD CONSTRAINT user_badges_user_badge_key UNIQUE (user_id, badge_code);


--
-- Name: users users_email_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_email_key UNIQUE (email);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- Name: volunteer_hours volunteer_hours_monthly_report_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.volunteer_hours
    ADD CONSTRAINT volunteer_hours_monthly_report_id_key UNIQUE (monthly_report_id);


--
-- Name: volunteer_hours volunteer_hours_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.volunteer_hours
    ADD CONSTRAINT volunteer_hours_pkey PRIMARY KEY (id);


--
-- Name: weather weather_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.weather
    ADD CONSTRAINT weather_pkey PRIMARY KEY (date, region);


--
-- Name: caregiver_applications_one_open; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX caregiver_applications_one_open ON public.caregiver_applications USING btree (user_id, tree_id) WHERE (status = ANY (ARRAY['pending'::text, 'approved'::text]));


--
-- Name: caregiver_applications_tree_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX caregiver_applications_tree_status_idx ON public.caregiver_applications USING btree (tree_id, status);


--
-- Name: caregiver_applications_user_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX caregiver_applications_user_idx ON public.caregiver_applications USING btree (user_id);


--
-- Name: monthly_reports_queue_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX monthly_reports_queue_idx ON public.monthly_reports USING btree (agency, submitted_at) WHERE (status = 'submitted'::text);


--
-- Name: monthly_reports_user_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX monthly_reports_user_idx ON public.monthly_reports USING btree (user_id);


--
-- Name: notifications_user_time_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX notifications_user_time_idx ON public.notifications USING btree (user_id, created_at DESC);


--
-- Name: organization_members_user_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX organization_members_user_idx ON public.organization_members USING btree (user_id);


--
-- Name: records_monthly_report_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX records_monthly_report_idx ON public.records USING btree (monthly_report_id);


--
-- Name: records_tree_type_time_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX records_tree_type_time_idx ON public.records USING btree (tree_id, type, recorded_at DESC);


--
-- Name: records_unreported_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX records_unreported_idx ON public.records USING btree (user_id, activity_date) WHERE ((type = 'activity'::text) AND (monthly_report_id IS NULL));


--
-- Name: records_user_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX records_user_idx ON public.records USING btree (user_id);


--
-- Name: rentals_item_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX rentals_item_status_idx ON public.rentals USING btree (item_id, status);


--
-- Name: rentals_user_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX rentals_user_idx ON public.rentals USING btree (user_id);


--
-- Name: reports_queue_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX reports_queue_idx ON public.reports USING btree (agency, is_trusted DESC, urgency, created_at) WHERE (status <> 'resolved'::text);


--
-- Name: story_entries_story_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX story_entries_story_idx ON public.story_entries USING btree (story_id);


--
-- Name: trees_agency_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX trees_agency_idx ON public.trees USING btree (agency);


--
-- Name: trees_district_dong_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX trees_district_dong_idx ON public.trees USING btree (district, dong);


--
-- Name: trees_location_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX trees_location_idx ON public.trees USING gist (location);


--
-- Name: trees_place_no_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX trees_place_no_key ON public.trees USING btree (COALESCE(road_name, dong, district), place_no);


--
-- Name: trees_section_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX trees_section_idx ON public.trees USING btree (district, COALESCE(road_name, dong, district));


--
-- Name: users_identity_ci_hash_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX users_identity_ci_hash_key ON public.users USING btree (identity_ci_hash) WHERE (identity_ci_hash IS NOT NULL);


--
-- Name: volunteer_hours_user_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX volunteer_hours_user_idx ON public.volunteer_hours USING btree (user_id, recorded_at);


--
-- Name: trees trees_reset_place_no; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trees_reset_place_no BEFORE UPDATE OF road_name, dong, district ON public.trees FOR EACH ROW EXECUTE FUNCTION public.reset_tree_place_no();


--
-- Name: caregiver_applications caregiver_applications_reviewed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.caregiver_applications
    ADD CONSTRAINT caregiver_applications_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES public.users(id);


--
-- Name: caregiver_applications caregiver_applications_tree_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.caregiver_applications
    ADD CONSTRAINT caregiver_applications_tree_id_fkey FOREIGN KEY (tree_id) REFERENCES public.trees(id);


--
-- Name: caregiver_applications caregiver_applications_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.caregiver_applications
    ADD CONSTRAINT caregiver_applications_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: monthly_reports monthly_reports_reviewed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.monthly_reports
    ADD CONSTRAINT monthly_reports_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES public.users(id);


--
-- Name: monthly_reports monthly_reports_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.monthly_reports
    ADD CONSTRAINT monthly_reports_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: notifications notifications_report_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_report_id_fkey FOREIGN KEY (report_id) REFERENCES public.reports(id);


--
-- Name: notifications notifications_tree_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_tree_id_fkey FOREIGN KEY (tree_id) REFERENCES public.trees(id);


--
-- Name: notifications notifications_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: organization_members organization_members_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.organization_members
    ADD CONSTRAINT organization_members_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id);


--
-- Name: organization_members organization_members_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.organization_members
    ADD CONSTRAINT organization_members_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: organization_sections organization_sections_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.organization_sections
    ADD CONSTRAINT organization_sections_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;


--
-- Name: record_photos record_photos_record_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.record_photos
    ADD CONSTRAINT record_photos_record_id_fkey FOREIGN KEY (record_id) REFERENCES public.records(id) ON DELETE CASCADE;


--
-- Name: record_sessions record_sessions_record_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.record_sessions
    ADD CONSTRAINT record_sessions_record_id_fkey FOREIGN KEY (record_id) REFERENCES public.records(id) ON DELETE CASCADE;


--
-- Name: records records_monthly_report_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.records
    ADD CONSTRAINT records_monthly_report_fk FOREIGN KEY (monthly_report_id, user_id) REFERENCES public.monthly_reports(id, user_id);


--
-- Name: records records_tree_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.records
    ADD CONSTRAINT records_tree_id_fkey FOREIGN KEY (tree_id) REFERENCES public.trees(id);


--
-- Name: records records_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.records
    ADD CONSTRAINT records_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: rentals rentals_handled_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rentals
    ADD CONSTRAINT rentals_handled_by_fkey FOREIGN KEY (handled_by) REFERENCES public.users(id);


--
-- Name: rentals rentals_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rentals
    ADD CONSTRAINT rentals_item_id_fkey FOREIGN KEY (item_id) REFERENCES public.rental_items(id);


--
-- Name: rentals rentals_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rentals
    ADD CONSTRAINT rentals_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: reports reports_handled_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reports
    ADD CONSTRAINT reports_handled_by_fkey FOREIGN KEY (handled_by) REFERENCES public.users(id);


--
-- Name: reports reports_record_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reports
    ADD CONSTRAINT reports_record_fk FOREIGN KEY (record_id, record_type) REFERENCES public.records(id, type);


--
-- Name: stories stories_tree_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stories
    ADD CONSTRAINT stories_tree_id_fkey FOREIGN KEY (tree_id) REFERENCES public.trees(id);


--
-- Name: story_entries story_entries_story_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.story_entries
    ADD CONSTRAINT story_entries_story_id_fkey FOREIGN KEY (story_id) REFERENCES public.stories(id) ON DELETE CASCADE;


--
-- Name: story_entries story_entries_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.story_entries
    ADD CONSTRAINT story_entries_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: story_reactions story_reactions_story_entry_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.story_reactions
    ADD CONSTRAINT story_reactions_story_entry_id_fkey FOREIGN KEY (story_entry_id) REFERENCES public.story_entries(id) ON DELETE CASCADE;


--
-- Name: tree_arrivals tree_arrivals_tree_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tree_arrivals
    ADD CONSTRAINT tree_arrivals_tree_id_fkey FOREIGN KEY (tree_id) REFERENCES public.trees(id) ON DELETE CASCADE;


--
-- Name: tree_arrivals tree_arrivals_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tree_arrivals
    ADD CONSTRAINT tree_arrivals_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: user_badges user_badges_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_badges
    ADD CONSTRAINT user_badges_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: volunteer_hours volunteer_hours_recorded_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.volunteer_hours
    ADD CONSTRAINT volunteer_hours_recorded_by_fkey FOREIGN KEY (recorded_by) REFERENCES public.users(id);


--
-- Name: volunteer_hours volunteer_hours_report_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.volunteer_hours
    ADD CONSTRAINT volunteer_hours_report_fk FOREIGN KEY (monthly_report_id, user_id) REFERENCES public.monthly_reports(id, user_id);


--
-- Name: volunteer_hours volunteer_hours_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.volunteer_hours
    ADD CONSTRAINT volunteer_hours_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- PostgreSQL database dump complete
--

\unrestrict dbmate


--
-- Dbmate schema migrations
--

INSERT INTO public.schema_migrations (version) VALUES
    ('20261020092817'),
    ('20261112120000'),
    ('20261112180000'),
    ('20261112190000'),
    ('20261117120000'),
    ('20261120120000'),
    ('20261120150000'),
    ('20261124140000'),
    ('20261126120000'),
    ('20261126190000'),
    ('20261128120000'),
    ('20261201170000'),
    ('20261201190000'),
    ('20261206120000'),
    ('20261207120000'),
    ('20261208120000'),
    ('20261208140000');
