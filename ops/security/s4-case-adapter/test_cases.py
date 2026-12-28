import json
import unittest
from unittest.mock import patch, MagicMock
from cases import project, read_case_queue, PATH, HOST

BASE={"scope":"s4:cases:read","observedAt":"2026-01-01T00:00:00.000Z","hasMore":False,"cases":[{"caseRef":"S4C-"+"a"*32,"kind":"guard","flags":["emailPending","emailAged"]}]}
def raw(d): return json.dumps(d).encode()
class TestCases(unittest.TestCase):
    def test_allowlist(self):
        self.assertEqual(project(raw(BASE))["cases"],BASE["cases"])
    def test_refuse_extra_fields_and_unknown_flags(self):
        for bad in [
            {**BASE,"cases":[{**BASE["cases"][0],"name":"SYNTHETIC"}]},
            {**BASE,"cases":[{**BASE["cases"][0],"flags":["rawEmail"]}]},
            {**BASE,"cases":[{**BASE["cases"][0],"flags":["emailAged"]}]},
            {**BASE,"cases":[BASE["cases"][0]]*2},
            {**BASE,"hasMore":True},
            {**BASE,"raw":"private"},
        ]:
            with self.assertRaises(ValueError): project(raw(bad))
    @patch("cases.http.client.HTTPSConnection")
    def test_disabled_never_calls(self, conn):
        with patch.dict("os.environ",{"S4_CASES_READ_TOKEN":"a"*43},clear=True):
            self.assertEqual(read_case_queue()["status"],"not_configured")
        conn.assert_not_called()
    @patch("cases.http.client.HTTPSConnection")
    def test_fixed_destination_only(self, conn):
        response=MagicMock(status=200);response.getheader.return_value="application/json";response.read.return_value=raw(BASE)
        conn.return_value.getresponse.return_value=response
        with patch.dict("os.environ",{"S4_CASES_READ_TOKEN":"a"*43,"S4_CASES_ADAPTER_ENABLED":"true"},clear=True):
            self.assertEqual(read_case_queue()["status"],"ok")
        self.assertEqual(conn.call_args.args,(HOST,443))
        self.assertEqual(conn.return_value.request.call_args.args,("GET",PATH))
    @patch("cases.http.client.HTTPSConnection")
    def test_redirect_and_bad_payload_rejected(self, conn):
        response=MagicMock(status=302);conn.return_value.getresponse.return_value=response
        with patch.dict("os.environ",{"S4_CASES_READ_TOKEN":"a"*43,"S4_CASES_ADAPTER_ENABLED":"true"},clear=True):
            self.assertEqual(read_case_queue()["status"],"blocked")
        response.read.assert_not_called()
if __name__=="__main__": unittest.main()
