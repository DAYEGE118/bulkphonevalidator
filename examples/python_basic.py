import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "packages" / "python-sdk"))

from bulkphonevalidator import BulkPhoneValidatorClient


def main() -> None:
    client = BulkPhoneValidatorClient(api_key=os.environ.get("BPV_API_KEY", ""))
    print("Gateway health:", client.health())

    if not client.api_key:
        print("Set BPV_API_KEY=bpv_test_... to run authenticated lookup examples.")
        return

    res = client.validate_phone("(415) 858-6273", default_country="US")
    print("Lookup result:", res)


if __name__ == "__main__":
    main()
