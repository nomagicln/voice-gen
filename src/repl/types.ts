export interface ParsedCommand {
  name: string;
  positional: string[];
  options: Record<string, string | boolean>;
}
