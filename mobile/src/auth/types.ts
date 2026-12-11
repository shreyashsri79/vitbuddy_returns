export type AccountUser = {
  id: string;
  email: string;
  full_name: string;
  avatar_url: string | null;
  reg_no: string;
  roles: string[];
  status: string;
};
export type CampusProfile = {
  hostel_block: string;
  room_no: string;
  branch: string;
  school: string;
  mess_type: "veg" | "non_veg" | "special";
  mess_caterer: string | null;
  semester_index: number;
  avatar_key?: string | null;
};
export type Account = { user: AccountUser; profile: CampusProfile | null };
export type SessionResponse = Account & {
  tokens: { access_token: string; refresh_token?: string; expires_in: number };
};
export type GoogleProfile = Pick<
  AccountUser,
  "full_name" | "email" | "avatar_url"
>;
export type GoogleResponse =
  | (SessionResponse & { requires_registration: false })
  | { requires_registration: true; google_profile: GoogleProfile };
