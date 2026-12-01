// Tests never write to the developer's real ~/.abap-adt-mcp/audit.jsonl.
process.env.MCP_AUDIT_FILE = process.env.MCP_AUDIT_FILE || 'off';
