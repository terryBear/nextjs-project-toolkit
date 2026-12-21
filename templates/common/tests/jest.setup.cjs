const file = expect.getState().testPath;
if (/__dbtests__|\.db\.test\.|[/\\]tests[/\\]db[/\\]/.test(file))
  throw Error("Database suites require the isolated test:db command");
