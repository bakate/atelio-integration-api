import { type DatabaseTarget, nameDatabaseTarget } from "../src/database.ts";

export const createSystemUnderTest = () => {
  let setting: string | undefined;
  return {
    givenDatabaseSetting: (value: string) => {
      setting = value;
    },
    nameTarget: (): DatabaseTarget => nameDatabaseTarget(setting),
  };
};
