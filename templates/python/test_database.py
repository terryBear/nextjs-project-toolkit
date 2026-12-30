import os
import unittest
from unittest.mock import Mock, patch

from database import open_database


class DatabaseTests(unittest.TestCase):
    @patch.dict(os.environ, {}, clear=True)
    def test_missing_configuration_fails_before_connecting(self):
        with self.assertRaises(RuntimeError):
            open_database()

    def test_passes_runtime_configuration_to_driver(self):
        env, module, factory, args = {
            "postgres": ({"DATABASE_URL": "local"}, "psycopg", "connect", ("local",)),
            "mongo": ({"MONGODB_URI": "local"}, "pymongo", "MongoClient", ("local",)),
            "supabase": (
                {"SUPABASE_URL": "local", "SUPABASE_ANON_KEY": "sample"},
                "supabase",
                "create_client",
                ("local", "sample"),
            ),
        }["__DB__"]
        driver = Mock()
        connect = getattr(driver, factory)
        with patch.dict(os.environ, env, clear=True), patch.dict("sys.modules", {module: driver}):
            self.assertIs(open_database(), connect.return_value)
        self.assertEqual(connect.call_args.args, args)
